// =========================================================================
// MARCA: nombre del producto, del estudio y logotipo.
// Para entregar el sistema a otro cliente se cambian SOLO este archivo, css/marca.css y favicon.svg.
// El resto del frontend lee estos valores (no hay textos de marca escritos en las paginas).
// =========================================================================
const MARCA = {
  producto: "SZ SAEL", // nombre corto: barra superior, titulos de pestana
  estudio: "GRUPO S&Z SAEL SAC", // razon social del estudio
  descripcion: "Gestion de clientes y expedientes tributarios",
  // Logotipo propio: monograma "SZ" trazado con lineas simples, sobre un cuadrado de esquinas redondeadas.
  // Los colores salen de css/marca.css (variables), asi que cambian solos con la marca.
  logo:
    '<svg viewBox="0 0 40 40" role="img" aria-label="Logotipo" xmlns="http://www.w3.org/2000/svg">' +
    '<rect width="40" height="40" rx="11" fill="var(--marca-primario)"/>' +
    '<g fill="none" stroke="var(--marca-sobre-primario)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M17.2 14.4c-1.5-1.6-6-1.8-6 1.4 0 3.4 6.9 2.3 6.9 6 0 3.2-4.7 3.5-6.9 1.4"/>' +
    '<path d="M22.2 14.2h7.4l-7.4 9.4h7.6"/>' +
    "</g></svg>",
  // Titulo de pestana: "Clientes - SZ SAEL"
  titulo(pagina) {
    return pagina ? `${pagina} - ${this.producto}` : this.producto;
  },
};
