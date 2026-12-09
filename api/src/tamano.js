// Tamaño de un producto agrupado como texto (HU-03 D7, reutilizado por HU-04 B9):
// 1500 ml -> "1.5 L", 1000 g -> "1 kg", 6 u -> "6 u", multipaquete -> "6 x 330 ml"; sin tamaño, null.
const redondear = (numero) => Math.round(numero * 1000) / 1000;

function formatearTamano({ tamano_valor: valor, tamano_unidad: unidad, multiplo }) {
  if (valor === null || unidad === null) {
    return null;
  }
  const cantidad = Number(valor);
  let texto;
  if (unidad === 'ml' && cantidad >= 1000) {
    texto = `${redondear(cantidad / 1000)} L`;
  } else if (unidad === 'g' && cantidad >= 1000) {
    texto = `${redondear(cantidad / 1000)} kg`;
  } else {
    texto = `${redondear(cantidad)} ${unidad}`;
  }
  return multiplo > 1 ? `${multiplo} x ${texto}` : texto;
}

module.exports = { formatearTamano };
