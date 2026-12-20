// VendasGov – Imóveis (Secretaria do Patrimônio da União): https://imoveis.vendasgov.serpro.gov.br
// Usa a mesma API pública que o próprio site usa para montar a lista (sem login).
// Modalidades lidas: leilão, concorrência (licitação) e venda direta. "Em processo" (ainda não à venda) fica de fora.
import { pedir } from '../rede.mjs';
import { tipoDe, normalizar } from '../../js/util.js';

export const ID = 'vendasgov';
export const NOME = 'VendasGov (imóveis da União)';
export const SITE = 'https://imoveis.vendasgov.serpro.gov.br';
const API = `${SITE}/api`;
export const SALAS = { leilao: 'Leilão', concorrencia: 'Concorrência', venda: 'Venda direta' };

export async function listar({ porPagina = 100, maxPaginas = 30 } = {}) {
  const itens = [];
  for (const sala of Object.keys(SALAS)) {
    for (let page = 0; page < maxPaginas; page++) {
      const r = await pedir(`${API}/public/imoveis?size=${porPagina}&page=${page}&sala=${sala}`, { como: 'json' });
      const lista = r?.content || [];
      itens.push(...lista.map((x) => ({ ...x, _sala: sala })));
      if (!r || page + 1 >= (r.totalPages || 0)) break;
    }
  }
  return itens;
}

export const detalhe = (id) => pedir(`${API}/public/imoveis/${id}`, { como: 'json' });
export const urlEdital = (caminho) => (caminho ? (caminho.startsWith('http') ? caminho : `${API}${caminho.startsWith('/') ? '' : '/'}${caminho}`) : null);

// Junta item da lista + detalhe no formato comum do app.
export function converter(item, det = null) {
  const e = det?.endereco || item.endereco || {};
  const tipo = det?.tipo?.nome || item.tipoImovel?.nome || '';
  const edital = det?.edital || null;
  const pend = [];
  if (det?.ocupacao) pend.push(`Ocupação: ${typeof det.ocupacao === 'object' ? JSON.stringify(det.ocupacao) : det.ocupacao}`);
  if (det?.pendenciaJudicial) pend.push(`Pendência judicial: ${det.pendenciaJudicial}`);
  if (det?.pendenciaDocumental) pend.push(`Pendência documental: ${det.pendenciaDocumental}`);
  if (det?.pendenciaDebitos) pend.push(`Pendência de débitos: ${det.pendenciaDebitos}`);
  if (item.preferencia || det?.preferencia) pend.push('Há direito de preferência registrado para este imóvel.');
  const descricao = [det?.descricao, det?.areaConstruida ? `Área construída: ${det.areaConstruida} m²` : '', det?.areaTerreno ? `Área do terreno: ${det.areaTerreno} m²` : '',
    det?.matricula ? `Matrícula ${det.matricula}` : '', e.complemento].filter(Boolean).join('. ');
  const preco = det?.valorItemEdital ?? item.valor ?? null;
  const avaliacao = det?.avaliacao?.valorEdital ?? null;
  const sala = item._sala || item.sala?.subtipo;
  return {
    id: `vendasgov-${item.id}`,
    fonte: ID,
    titulo: `${tipo || 'Imóvel'} em ${e.bairro && normalizar(e.bairro) !== normalizar(e.cidade) ? e.bairro + ', ' : ''}${e.cidade || ''}`,
    tipo: tipoDe(tipo),
    uf: (e.estado || '').toUpperCase(), cidade: e.cidade || '', bairro: e.bairro || '',
    endereco: [e.logradouro, e.numero].filter(Boolean).join(', '), cep: e.cep || '',
    preco, avaliacao,
    desconto_pct: preco && avaliacao && avaliacao > preco ? Math.round((1 - preco / avaliacao) * 100) : null,
    modalidade: `${SALAS[sala] || sala} – União (SPU)`,
    natureza: 'dono',
    vendedor: det?.superintendencia?.nome || item.orgao?.nome || 'Secretaria do Patrimônio da União',
    datas: { sessao: edital?.dtCertame || item.dataSessao || null, abertura: edital?.dtAberturaSolicitacaoCompra || item.dtAberturaSolicitacaoCompra || null, expira: item.dtExpiracao || null },
    edital_numero: edital?.numero || null,
    url_edital: urlEdital(edital?.arquivoEdital),
    url: `${SITE}/imovel/${item.id}${item.idItemEdital ? '/' + item.idItemEdital : ''}`,
    descricao,
    texto: [descricao, ...pend].filter(Boolean).join('\n'),
    edital_id: edital?.id ? `vendasgov-${edital.id}` : null,
    vendido: Boolean(item.vendido)
  };
}
