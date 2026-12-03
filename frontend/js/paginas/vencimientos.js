// Calendario tributario (pages/vencimientos.html). Requiere api.js, ui.js, layout.js.
requiereSesion();
renderLayout("vencimientos.html", "Calendario tributario");
if (!puedeEscribir()) document.getElementById("btn-nuevo-vencimiento").style.display = "none";

let vencimientosActuales = [];

async function cargarClientesEnSelect() {
  const select = document.getElementById("v_id_cliente");
  try {
    const clientes = await apiFetch("/clientes");
    clientes
      .filter((c) => c.estado === "Activo")
      .forEach((c) => {
        const opt = document.createElement("option");
        opt.value = c.id_cliente;
        opt.textContent = `${c.razon_social_nombres} (${c.numero_documento})`;
        select.appendChild(opt);
      });
  } catch (err) {
    mostrarAviso(`No se pudo cargar la lista de clientes: ${err.message}`, "error");
  }
}

async function marcarCumplido(id) {
  try {
    await apiFetch(`/vencimientos/${id}/estado`, {
      method: "PATCH",
      body: JSON.stringify({ estado: "Cumplido" }),
    });
    mostrarAviso("Vencimiento marcado como cumplido.", "exito");
    cargar();
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

function filaVencimiento(v) {
  const accion =
    v.estado !== "Cumplido" && puedeEscribir()
      ? `<button type="button" class="btn btn--secundario btn--sm" data-accion="cumplir" data-id="${Number(v.id_vencimiento)}">Marcar cumplido</button>`
      : "";
  return `<tr>
    <td class="celda-principal">${escapeHtml(v.razon_social_nombres)}</td>
    <td>${escapeHtml(v.tipo_obligacion)}</td>
    <td class="fecha">${escapeHtml(formatearFecha(v.fecha_vencimiento))}</td>
    <td>${insignia(v.estado)}</td>
    <td>${escapeHtml(v.observaciones || "")}</td>
    <td class="acciones">${accion}</td>
  </tr>`;
}

async function cargar() {
  const estado = document.getElementById("f-estado").value;
  if (vencimientosActuales.length === 0) estadoLista("vencimientos", "cargando", "Cargando vencimientos…");
  try {
    vencimientosActuales = await apiFetch(estado ? `/vencimientos?estado=${encodeURIComponent(estado)}` : "/vencimientos");
    if (vencimientosActuales.length === 0) {
      estadoLista(
        "vencimientos",
        "vacio",
        estado ? "No hay vencimientos con ese estado" : "No hay vencimientos registrados",
        estado ? "Pruebe con otro estado." : puedeEscribir() ? "Registre el primero con el botón Nuevo vencimiento." : "",
      );
      return;
    }
    reemplazarFilas("tabla-vencimientos", vencimientosActuales.map(filaVencimiento));
    estadoLista("vencimientos", null);
  } catch (err) {
    mostrarErrorLista("vencimientos", err);
  }
}

delegarAcciones(document.getElementById("tabla-vencimientos"), {
  cumplir: (id) => marcarCumplido(id),
});

document.getElementById("f-estado").addEventListener("change", cargar);
document.getElementById("btn-nuevo-vencimiento").addEventListener("click", (e) => {
  document.getElementById("error-vencimiento").textContent = "";
  abrirDialogo("modal-bg", e.currentTarget);
});

document.getElementById("form-vencimiento").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById("error-vencimiento");
  errorBox.textContent = "";
  try {
    await conBotonOcupado(e.target.querySelector("[type=submit]"), "Guardando…", () =>
      apiFetch("/vencimientos", {
        method: "POST",
        body: JSON.stringify({
          id_cliente: document.getElementById("v_id_cliente").value,
          tipo_obligacion: document.getElementById("v_tipo_obligacion").value,
          fecha_vencimiento: document.getElementById("v_fecha_vencimiento").value,
          dias_anticipacion_alerta: document.getElementById("v_dias_anticipacion").value,
          observaciones: document.getElementById("v_observaciones").value,
        }),
      }),
    );
    mostrarAviso("Vencimiento registrado.", "exito");
    cerrarDialogo("modal-bg");
    e.target.reset();
    document.getElementById("v_dias_anticipacion").value = 5;
    cargar();
  } catch (err) {
    errorBox.textContent = err.message;
  }
});

cargarClientesEnSelect();
cargar();
