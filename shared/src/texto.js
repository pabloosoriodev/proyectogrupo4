// Normalización de texto para la búsqueda (contrato HU-03, sección B; igual que N7 de HU-02):
// minúsculas, sin tildes, los signos se tratan como espacios, espacios simples y sin espacios al
// inicio ni al final.
function normalizarTexto(texto) {
  return String(texto)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

module.exports = { normalizarTexto };
