// =========================================================================
// Paginador de las listas que paginan en el servidor (Clientes y Calendario en vista Lista).
//   const pag = crearPaginador({ contenedor: "paginador-clientes", etiqueta: "clientes", alCambiar: cargar });
//   pag.pagina / pag.limite           -> lo que se pide al servidor
//   pag.mostrar({ total, pagina, paginas, limite })  -> dibuja "Mostrando 1–25 de 134", Anterior, Siguiente y "Por pagina"
//   pag.primera()                      -> vuelve a la pagina 1 (al cambiar un filtro u orden)
// Con pocos resultados (hasta la opcion mas chica) no se muestra nada: no hay nada que paginar.
// Requiere js/api.js (traerTodasLasPaginas usa apiFetch).
// =========================================================================
const TAMANOS_DE_PAGINA = [10, 25, 50, 100];

function crearPaginador({ contenedor, etiqueta, alCambiar, limiteInicial = 25 }) {
  const raiz = document.getElementById(contenedor);
  const estado = { pagina: 1, limite: limiteInicial, paginas: 1 };
  const id = `${contenedor}-limite`;

  raiz.innerHTML = `
    <p class="paginador__resumen" id="${id}-resumen" role="status"></p>
    <div class="paginador__controles">
      <label class="paginador__limite" for="${id}">Por página
        <select id="${id}">${TAMANOS_DE_PAGINA.map((n) => `<option value="${n}"${n === limiteInicial ? " selected" : ""}>${n}</option>`).join("")}</select>
      </label>
      <button type="button" class="btn btn--secundario btn--sm" data-paginador="anterior">Anterior</button>
      <span class="paginador__pagina" id="${id}-pagina"></span>
      <button type="button" class="btn btn--secundario btn--sm" data-paginador="siguiente">Siguiente</button>
    </div>`;
  raiz.setAttribute("role", "navigation");
  raiz.setAttribute("aria-label", `Paginación de ${etiqueta}`);

  const anterior = raiz.querySelector('[data-paginador="anterior"]');
  const siguiente = raiz.querySelector('[data-paginador="siguiente"]');

  function ir(pagina) {
    if (pagina < 1 || pagina > estado.paginas || pagina === estado.pagina) return;
    estado.pagina = pagina;
    alCambiar();
  }
  anterior.addEventListener("click", () => ir(estado.pagina - 1));
  siguiente.addEventListener("click", () => ir(estado.pagina + 1));
  raiz.querySelector("select").addEventListener("change", (e) => {
    estado.limite = Number(e.target.value);
    estado.pagina = 1;
    alCambiar();
  });

  return {
    get pagina() {
      return estado.pagina;
    },
    get limite() {
      return estado.limite;
    },
    primera() {
      estado.pagina = 1;
    },
    // Si el servidor dice que la pagina pedida ya no existe (por ejemplo, tras filtrar), devuelve la ultima que si existe.
    ajustar(paginas) {
      return estado.pagina > paginas ? paginas : null;
    },
    irA(pagina) {
      estado.pagina = pagina;
    },
    mostrar({ total, pagina, paginas, limite }) {
      estado.pagina = pagina;
      estado.paginas = paginas;
      estado.limite = limite;
      raiz.querySelector("select").value = String(limite);
      raiz.hidden = total <= TAMANOS_DE_PAGINA[0];
      const desde = total === 0 ? 0 : (pagina - 1) * limite + 1;
      const hasta = Math.min(pagina * limite, total);
      raiz.querySelector(`#${id}-resumen`).textContent = `Mostrando ${desde}–${hasta} de ${total} ${etiqueta}`;
      raiz.querySelector(`#${id}-pagina`).textContent = `Página ${pagina} de ${paginas}`;
      anterior.disabled = pagina <= 1;
      siguiente.disabled = pagina >= paginas;
    },
    ocultar() {
      raiz.hidden = true;
    },
  };
}

// Trae TODAS las filas que cumplen los filtros (para exportar a CSV), de a 100 por consulta, que es el maximo del servidor.
// params: URLSearchParams con los filtros y el orden, sin pagina ni limite.
async function traerTodasLasPaginas(ruta, params) {
  const todas = [];
  let pagina = 1;
  let paginas = 1;
  do {
    const consulta = new URLSearchParams(params);
    consulta.set("pagina", pagina);
    consulta.set("limite", 100);
    const r = await apiFetch(`${ruta}?${consulta}`);
    todas.push(...r.datos);
    paginas = r.paginas;
    pagina += 1;
  } while (pagina <= paginas);
  return todas;
}
