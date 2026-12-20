// Localização aproximada pelo centro (centroide) do município, com a lista oficial do IBGE (data/municipios.json).
// Não há coordenada exata da maioria dos imóveis: o raio conta a partir do centro da cidade do imóvel.
import { normalizar } from './util.js';

export function indiceMunicipios(municipios) {
  const mapa = new Map();
  for (const [uf, lista] of Object.entries(municipios.ufs || {})) {
    for (const [nome, lat, lng] of lista) mapa.set(`${uf}|${normalizar(nome)}`, { nome, uf, lat, lng });
  }
  return mapa;
}

// Grafias diferentes entre as fontes e o IBGE ("SAO PAULO", "Embu", "Mogi-Mirim").
const APELIDOS = { 'embu': 'embu das artes', 'mogi mirim': 'mogi mirim', 'santa barbara d oeste': 'santa barbara d oeste', 'parati': 'paraty' };

export function acharMunicipio(indice, cidade, uf) {
  if (!cidade || !uf) return null;
  const n = normalizar(cidade);
  return indice.get(`${uf}|${n}`) || indice.get(`${uf}|${APELIDOS[n] || ''}`) || null;
}

export function distanciaKm(a, b) {
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat); const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Quais UFs têm algum município dentro do raio (para baixar só os arquivos necessários).
export function ufsNoRaio(municipios, centro, km) {
  const ufs = new Set();
  for (const [uf, lista] of Object.entries(municipios.ufs || {})) {
    if (lista.some(([, lat, lng]) => lat != null && distanciaKm(centro, { lat, lng }) <= km)) ufs.add(uf);
  }
  return [...ufs];
}
