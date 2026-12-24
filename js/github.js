// Conversa do app com o GitHub, usando um token "fine-grained" só deste repositório, guardado só no aparelho.
// Serve para: rodar a varredura agora, enviar a planilha da Caixa e ligar os avisos no celular.
import { selar } from './vendor/selar.js';

const API = 'https://api.github.com';
export const WORKFLOW = 'varredura.yml';

export const PASSOS_TOKEN = [
  ['Abra a página de novo token do GitHub (entre na sua conta se pedir). O link já tenta preencher nome, validade de 1 ano e permissões; o que vier vazio, preencha como abaixo', 'https://github.com/settings/personal-access-tokens/new?name=Radar%20de%20Leiloes&description=Botao%20varrer%20e%20avisos%20do%20Radar%20de%20Leiloes&target_name=newtonsanches&expires_in=365&actions=write&contents=write&secrets=write'],
  ['Token name: "Radar de Leiloes". Expiration: 1 ano (ou o prazo que preferir)', null],
  ['Repository access: "Only select repositories" e escolha radar-de-leiloes', null],
  ['Permissions → Repository permissions: Actions = Read and write; Contents = Read and write; Secrets = Read and write', null],
  ['Toque em "Generate token", copie o token (começa com github_pat_) e cole aqui embaixo', null]
];

export class ErroGitHub extends Error {}

async function gh(cfg, caminho, { metodo = 'GET', corpo } = {}) {
  if (!cfg?.token) throw new ErroGitHub('Cadastre o token do GitHub em Ajustes.');
  const r = await fetch(`${API}${caminho}`, {
    method: metodo,
    headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${cfg.token}`, 'x-github-api-version': '2022-11-28', ...(corpo ? { 'content-type': 'application/json' } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined
  });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const dica = r.status === 401 ? ' (token inválido ou vencido)' : r.status === 403 || r.status === 404 ? ' (o token não tem a permissão necessária para este repositório)' : '';
    throw new ErroGitHub(`${j.message || 'erro ' + r.status}${dica}`);
  }
  return j;
}

const repo = (cfg) => `/repos/${cfg.repo}`;

export async function testar(cfg) {
  const r = await gh(cfg, repo(cfg));
  return { nome: r.full_name, ramo: r.default_branch, publico: !r.private };
}

export async function rodarVarredura(cfg, { fontes = '', avisoTeste = false } = {}) {
  const info = await gh(cfg, repo(cfg));
  const inputs = avisoTeste ? { fontes, aviso_teste: 'sim' } : { fontes };
  await gh(cfg, `${repo(cfg)}/actions/workflows/${WORKFLOW}/dispatches`, { metodo: 'POST', corpo: { ref: info.default_branch, inputs } });
  return true;
}

export async function ultimaVarredura(cfg) {
  const r = await gh(cfg, `${repo(cfg)}/actions/workflows/${WORKFLOW}/runs?per_page=1`);
  const run = r.workflow_runs?.[0];
  return run ? { status: run.status, conclusao: run.conclusion, inicio: run.run_started_at || run.created_at, url: run.html_url } : null;
}

const base64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };

// Grava vários arquivos num único commit (API de dados do Git: aguenta arquivos grandes, como a planilha de SP).
export async function gravarArquivos(cfg, arquivos, mensagem) {
  const info = await gh(cfg, repo(cfg));
  const ramo = info.default_branch;
  const ref = await gh(cfg, `${repo(cfg)}/git/ref/heads/${ramo}`);
  const commitAtual = await gh(cfg, `${repo(cfg)}/git/commits/${ref.object.sha}`);
  const tree = [];
  for (const a of arquivos) {
    const bytes = typeof a.conteudo === 'string' ? new TextEncoder().encode(a.conteudo) : a.conteudo;
    const blob = await gh(cfg, `${repo(cfg)}/git/blobs`, { metodo: 'POST', corpo: { content: base64(bytes), encoding: 'base64' } });
    tree.push({ path: a.caminho, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const novaArvore = await gh(cfg, `${repo(cfg)}/git/trees`, { metodo: 'POST', corpo: { base_tree: commitAtual.tree.sha, tree } });
  const novo = await gh(cfg, `${repo(cfg)}/git/commits`, { metodo: 'POST', corpo: { message: mensagem, tree: novaArvore.sha, parents: [ref.object.sha] } });
  await gh(cfg, `${repo(cfg)}/git/refs/heads/${ramo}`, { metodo: 'PATCH', corpo: { sha: novo.sha } });
  return novo.sha;
}

export async function lerArquivo(cfg, caminho) {
  try {
    const r = await gh(cfg, `${repo(cfg)}/contents/${caminho}`);
    return new TextDecoder().decode(Uint8Array.from(atob(r.content.replace(/\n/g, '')), (c) => c.charCodeAt(0)));
  } catch { return null; }
}

// Grava um segredo do GitHub Actions (cifrado no aparelho com a chave pública do repositório).
export async function gravarSegredo(cfg, nome, valor) {
  const chave = await gh(cfg, `${repo(cfg)}/actions/secrets/public-key`);
  const pk = Uint8Array.from(atob(chave.key), (c) => c.charCodeAt(0));
  const cifrado = selar(new TextEncoder().encode(valor), pk);
  await gh(cfg, `${repo(cfg)}/actions/secrets/${nome}`, { metodo: 'PUT', corpo: { encrypted_value: base64(cifrado), key_id: chave.key_id } });
  return true;
}
