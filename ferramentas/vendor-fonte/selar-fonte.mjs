// Fonte do js/vendor/selar.js: "sealed box" do libsodium (crypto_box_seal), exigida pela API de segredos do GitHub.
import nacl from 'tweetnacl';
import { blake2b } from 'blakejs';
export function selar(mensagem, chavePublica) {
  const ep = nacl.box.keyPair();
  const entrada = new Uint8Array(64); entrada.set(ep.publicKey); entrada.set(chavePublica, 32);
  const nonce = blake2b(entrada, undefined, 24);
  const cifrado = nacl.box(mensagem, nonce, chavePublica, ep.secretKey);
  const saida = new Uint8Array(32 + cifrado.length); saida.set(ep.publicKey); saida.set(cifrado, 32);
  return saida;
}
