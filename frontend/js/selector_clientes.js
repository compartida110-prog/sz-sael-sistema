// =========================================================================
// Lista desplegable de clientes que NO trae a todos: muestra los primeros 50 (por nombre) y se acota escribiendo en un cuadro de
// busqueda (el filtro lo hace el servidor). Con miles de clientes la pagina no descarga ni pinta la lista entera.
//   const selector = crearSelectorDeClientes({ select: "v_id_cliente", buscador: "v_buscar_cliente", ayuda: "ayuda-cliente", soloActivos: true });
//   selector.cargar();   // llena la lista (tambien se llama sola al escribir en el buscador)
// La opcion elegida se conserva aunque una busqueda posterior ya no la incluya. Requiere js/api.js y js/ui.js.
// =========================================================================
function crearSelectorDeClientes({ select, buscador, ayuda, soloActivos = false, tamano = 50, esperaMs = 250 }) {
  const lista = document.getElementById(select);
  const campo = document.getElementById(buscador);
  const nota = ayuda ? document.getElementById(ayuda) : null;
  let numeroDeCarga = 0; // descarta respuestas viejas si se escribe mas rapido de lo que responde el servidor
  let espera = null;

  async function cargar() {
    const esta = ++numeroDeCarga;
    const params = new URLSearchParams({ pagina: 1, limite: tamano, orden: "nombre-asc" });
    if (soloActivos) params.set("estado", "Activo");
    const texto = campo.value.trim();
    if (texto) params.set("buscar", texto);
    try {
      const r = await apiFetch(`/clientes?${params}`);
      if (esta !== numeroDeCarga) return;
      const elegido = lista.value;
      const opcionElegida = elegido ? [...lista.options].find((o) => o.value === elegido) : null;
      const marcador = lista.options[0]; // "Seleccione un cliente…"
      lista.replaceChildren(marcador);
      r.datos.forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.id_cliente;
        opt.textContent = `${textoVisible(c.razon_social_nombres)} (${c.numero_documento})`;
        lista.appendChild(opt);
      });
      if (opcionElegida && !r.datos.some((c) => String(c.id_cliente) === elegido)) lista.appendChild(opcionElegida);
      lista.value = elegido;
      if (nota) {
        nota.textContent =
          r.total === 0
            ? "Ningún cliente coincide con la búsqueda."
            : r.total > r.datos.length
              ? `Se muestran ${r.datos.length} de ${r.total} clientes. Escriba parte del nombre o del RUC para acotar la lista.`
              : "";
      }
    } catch (err) {
      if (esta === numeroDeCarga) mostrarAviso(`No se pudo cargar la lista de clientes: ${err.message}`, "error");
    }
  }

  campo.addEventListener("input", () => {
    clearTimeout(espera);
    espera = setTimeout(cargar, esperaMs);
  });
  return { cargar };
}
