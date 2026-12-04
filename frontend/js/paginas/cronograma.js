// Cronograma de obligaciones por ultimo digito del RUC (pages/cronograma.html). Requiere api.js, ui.js, tablas.js, layout.js.
requiereSesion();
renderLayout("cronograma.html", "Cronograma de obligaciones");
if (!puedeEscribir()) {
  document.getElementById("btn-cargar").style.display = "none";
  document.getElementById("btn-generar").style.display = "none";
  document.getElementById("f-dias").closest(".campo").style.display = "none";
}

let gruposActuales = [];
let cargaActual = 0; // descarta respuestas viejas si se cambia de periodo rapido

// ---------- Periodo ----------
// Periodo por defecto: el mes anterior (en diciembre se declara lo de noviembre).
function periodoAnterior() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function etiquetaPeriodo(periodo) {
  const [anio, mes] = periodo.split("-");
  return `${mes}/${anio}`;
}

const REGEX_PERIODO = /^\d{4}-(0[1-9]|1[0-2])$/;
const periodoElegido = () => document.getElementById("f-periodo").value;

// ---------- Digitos ----------
// "5" -> [5];  "2, 3" o "2 y 3" -> [2, 3];  "4-6" -> [4, 5, 6]. Devuelve { digitos } o { error }.
function leerDigitos(texto) {
  const limpio = String(texto || "")
    .toLowerCase()
    .replace(/[–—]/g, "-")
    .replace(/\by\b/g, ",");
  const trozos = limpio.split(/[,;\s]+/).filter(Boolean);
  if (trozos.length === 0) return { error: "Escriba al menos un dígito del 0 al 9." };
  const digitos = new Set();
  for (const t of trozos) {
    const rango = /^(\d)-(\d)$/.exec(t);
    if (/^\d$/.test(t)) {
      digitos.add(Number(t));
    } else if (rango) {
      const [desde, hasta] = [Number(rango[1]), Number(rango[2])];
      if (desde > hasta) return { error: `El rango ${t} está al revés; escriba ${hasta}-${desde}.` };
      for (let d = desde; d <= hasta; d++) digitos.add(d);
    } else {
      return { error: `"${t}" no es un dígito del 0 al 9. Use, por ejemplo, 5, 2 y 3, o 4-6.` };
    }
  }
  return { digitos: [...digitos].sort((a, b) => a - b) };
}

// [2] -> "2";  [2, 3] -> "2 y 3";  [0, 1, 2] -> "0, 1 y 2"
function textoDigitos(digitos) {
  if (digitos.length === 1) return String(digitos[0]);
  return `${digitos.slice(0, -1).join(", ")} y ${digitos[digitos.length - 1]}`;
}

// ---------- Tabla ----------
// Una fila por obligacion y fecha, con todos los digitos que comparten esa fecha (como lo publica la SUNAT).
function agruparEntradas(entradas) {
  const grupos = new Map();
  for (const e of entradas) {
    const aplicaA = e.aplica_a || "Juridica";
    const clave = `${e.obligacion}|${aplicaA}|${e.fecha_vencimiento}`;
    if (!grupos.has(clave))
      grupos.set(clave, { obligacion: e.obligacion, periodo: e.periodo, aplicaA, fecha: e.fecha_vencimiento, digitos: [] });
    grupos.get(clave).digitos.push(e.ultimo_digito);
  }
  return [...grupos.values()].sort(
    (a, b) => compararTexto(a.obligacion, b.obligacion) || a.aplicaA.localeCompare(b.aplicaA) || a.fecha.localeCompare(b.fecha),
  );
}

const ETIQUETA_TIPO = { Juridica: "Empresas", Natural: "Personas naturales" };

function filaGrupo(g, i) {
  const dias = diasHasta(g.fecha);
  const plazo = dias === null ? "" : textoDias(dias);
  const quitar = puedeEscribir()
    ? `<button type="button" class="btn btn--peligro-suave btn--sm" data-accion="quitar" data-id="${i}">Quitar</button>`
    : "";
  return `<tr>
    <td class="celda-principal">${escapeHtml(textoVisible(g.obligacion))}</td>
    <td>${ETIQUETA_TIPO[g.aplicaA]}</td>
    <td>${escapeHtml(textoDigitos(g.digitos))}</td>
    <td class="fecha"><span class="fecha__valor">${escapeHtml(formatearFecha(g.fecha))}${plazo ? `<span class="fecha__plazo">${escapeHtml(plazo)}</span>` : ""}</span></td>
    <td class="acciones">${quitar}</td>
  </tr>`;
}

async function cargarCronograma() {
  const periodo = periodoElegido();
  const esta = ++cargaActual;
  if (!REGEX_PERIODO.test(periodo)) {
    gruposActuales = [];
    estadoLista("cronograma", "vacio", "Elija un período", "Indique el mes y el año del período tributario.");
    return;
  }
  estadoLista("cronograma", "cargando", "Cargando el cronograma…");
  try {
    const entradas = await apiFetch(`/cronograma?periodo=${encodeURIComponent(periodo)}`);
    if (esta !== cargaActual) return;
    gruposActuales = agruparEntradas(entradas);
    if (gruposActuales.length === 0) {
      estadoLista(
        "cronograma",
        "vacio",
        `No hay fechas cargadas para ${etiquetaPeriodo(periodo)}`,
        puedeEscribir() ? "Cárguelas con el botón Cargar fechas; las publica la SUNAT en su cronograma." : "",
      );
      return;
    }
    reemplazarFilas("tabla-cronograma", gruposActuales.map(filaGrupo));
    estadoLista("cronograma", null);
  } catch (err) {
    if (esta === cargaActual) mostrarErrorLista("cronograma", err);
  }
}

// ---------- Cargar fechas (formulario) ----------
let contadorFilas = 0;

function agregarFila() {
  const n = ++contadorFilas;
  const fila = document.createElement("div");
  fila.className = "fila-fecha";
  fila.innerHTML = `
    <div class="campo"><input id="cr_digitos_${n}" inputmode="numeric" autocomplete="off" placeholder="Ej. 2, 3 o 4-6" maxlength="30" aria-describedby="ayuda-digitos"></div>
    <div class="campo"><input id="cr_fecha_${n}" type="date"></div>
    <button type="button" class="btn btn--fantasma btn--sm" data-quitar-fila>Quitar</button>`;
  document.getElementById("filas-fechas").appendChild(fila);
  numerarFilas();
  return fila;
}

// Etiquetas accesibles ("Dígitos de la fila 2") y el boton Quitar solo si hay mas de una fila.
function numerarFilas() {
  const filas = [...document.querySelectorAll("#filas-fechas .fila-fecha")];
  filas.forEach((fila, i) => {
    fila.querySelector('[id^="cr_digitos_"]').setAttribute("aria-label", `Dígitos del RUC de la fila ${i + 1}`);
    fila.querySelector('[id^="cr_fecha_"]').setAttribute("aria-label", `Fecha de vencimiento de la fila ${i + 1}`);
    const quitar = fila.querySelector("[data-quitar-fila]");
    quitar.hidden = filas.length === 1;
    quitar.setAttribute("aria-label", `Quitar la fila ${i + 1}`);
  });
  document.getElementById("btn-agregar-fila").hidden = filas.length >= 10;
}

function abrirFormulario(disparador) {
  const form = document.getElementById("form-cronograma");
  form.reset();
  limpiarErroresDeCampos(form);
  document.getElementById("error-cronograma").textContent = "";
  document.getElementById("filas-fechas").replaceChildren();
  agregarFila();
  document.getElementById("cr_periodo").value = periodoElegido();
  abrirDialogo("modal-bg", disparador);
}

const reglasFormulario = {
  cr_periodo: (v) => (REGEX_PERIODO.test(v) ? "" : "Elija un mes y un año válidos (por ejemplo 2026-11)."),
};

// Revisa las filas de fechas. Devuelve { fechas } (digito -> fecha) o null si marco errores.
function leerFilasFechas(periodo) {
  const filas = [...document.querySelectorAll("#filas-fechas .fila-fecha")];
  const llenas = filas.filter((f) => f.querySelector('[id^="cr_digitos_"]').value.trim() || f.querySelector('[id^="cr_fecha_"]').value);
  const aRevisar = llenas.length ? llenas : [filas[0]]; // todas vacias: se avisa en la primera
  const fechas = {};
  const usados = new Map();
  let primero = null;
  const fallo = (idCampo, mensaje) => {
    marcarCampo(idCampo, mensaje);
    if (!primero) primero = document.getElementById(idCampo);
  };
  for (const fila of aRevisar) {
    const campoDigitos = fila.querySelector('[id^="cr_digitos_"]');
    const campoFecha = fila.querySelector('[id^="cr_fecha_"]');
    const { digitos, error } = leerDigitos(campoDigitos.value);
    const fecha = campoFecha.value;
    if (error) fallo(campoDigitos.id, error);
    else {
      const repetido = digitos.find((d) => usados.has(d));
      if (repetido !== undefined) fallo(campoDigitos.id, `El dígito ${repetido} ya está en otra fila; cada dígito lleva una sola fecha.`);
      else digitos.forEach((d) => usados.set(d, campoFecha.id));
    }
    if (!fecha) fallo(campoFecha.id, "Complete este campo.");
    else if (fecha < `${periodo}-01`) fallo(campoFecha.id, "La fecha no puede ser anterior al período.");
    if (!error && fecha) digitos.forEach((d) => (fechas[d] = fecha));
  }
  if (primero) {
    primero.focus();
    return null;
  }
  return fechas;
}

document.getElementById("form-cronograma").addEventListener("submit", async (e) => {
  e.preventDefault();
  const errorBox = document.getElementById("error-cronograma");
  errorBox.textContent = "";
  if (!validarFormulario(e.target, reglasFormulario)) return;
  const periodo = document.getElementById("cr_periodo").value;
  const fechas = leerFilasFechas(periodo);
  if (!fechas) return;
  try {
    const respuesta = await conBotonOcupado(document.getElementById("btn-guardar-cronograma"), "Guardando…", () =>
      apiFetch("/cronograma", {
        method: "POST",
        body: JSON.stringify({
          obligacion: document.getElementById("cr_obligacion").value,
          periodo,
          aplica_a: document.getElementById("cr_aplica_a").value,
          fechas,
        }),
      }),
    );
    const n = Object.keys(fechas).length;
    const movidos = Number(respuesta && respuesta.vencimientos_actualizados) || 0;
    mostrarAviso(
      `Fechas guardadas (${n} ${n === 1 ? "dígito" : "dígitos"}).` +
        (movidos > 0
          ? ` Se actualizó la fecha de ${movidos} ${movidos === 1 ? "vencimiento ya generado" : "vencimientos ya generados"}.`
          : ""),
      "exito",
    );
    cerrarDialogo("modal-bg");
    document.getElementById("f-periodo").value = periodo;
    cargarCronograma();
  } catch (err) {
    errorBox.textContent = err.message;
  }
});

document.getElementById("btn-cargar").addEventListener("click", (e) => abrirFormulario(e.currentTarget));
document.getElementById("btn-agregar-fila").addEventListener("click", () => {
  agregarFila().querySelector("input").focus();
});
document.getElementById("filas-fechas").addEventListener("click", (e) => {
  const quitar = e.target.closest("[data-quitar-fila]");
  if (!quitar) return;
  const fila = quitar.closest(".fila-fecha");
  const siguiente = fila.nextElementSibling || fila.previousElementSibling;
  fila.remove();
  numerarFilas();
  if (siguiente) siguiente.querySelector("input").focus();
});

// ---------- Quitar fechas ----------
async function quitarGrupo(indice, disparador) {
  const g = gruposActuales[indice];
  if (!g) return;
  const acepto = await confirmar({
    titulo: "¿Quitar estas fechas del cronograma?",
    mensaje: `${textoVisible(g.obligacion)} (${ETIQUETA_TIPO[g.aplicaA].toLowerCase()}), dígitos ${textoDigitos(g.digitos)}, vence ${formatearFecha(g.fecha)}. Los vencimientos que ya se generaron con esta fecha no se borran.`,
    confirmar: "Quitar",
    peligro: true,
    disparador,
  });
  if (!acepto) return;
  try {
    const query = `obligacion=${encodeURIComponent(g.obligacion)}&periodo=${encodeURIComponent(g.periodo)}&fecha=${encodeURIComponent(g.fecha)}&aplica_a=${encodeURIComponent(g.aplicaA)}`;
    await apiFetch(`/cronograma?${query}`, { method: "DELETE" });
    mostrarAviso("Fechas quitadas del cronograma.", "exito");
    cargarCronograma();
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

delegarAcciones(document.getElementById("tabla-cronograma"), { quitar: (i, el) => quitarGrupo(i, el) });

// ---------- Generar vencimientos ----------
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

// "Ana, Beta y 2 más"
function resumenNombres(clientes) {
  const nombres = clientes.map((c) => `${textoVisible(c.razon_social_nombres)} (termina en ${c.ultimo_digito})`);
  if (nombres.length <= 3) return nombres.join("; ");
  return `${nombres.slice(0, 3).join("; ")} y ${nombres.length - 3} más`;
}

async function generarVencimientos(disparador) {
  const periodo = periodoElegido();
  if (!REGEX_PERIODO.test(periodo)) {
    mostrarAviso("Elija el período tributario.", "error");
    return;
  }
  if (gruposActuales.length === 0) {
    mostrarAviso(`Primero cargue las fechas del cronograma de ${etiquetaPeriodo(periodo)}.`, "info");
    return;
  }
  const campoDias = document.getElementById("f-dias");
  const dias = campoDias.value.trim();
  if (!/^\d+$/.test(dias) || Number(dias) > 365) {
    marcarCampo("f-dias", "Escriba un número de 0 a 365.");
    campoDias.focus();
    return;
  }
  limpiarErroresDeCampos(document.querySelector(".herramientas"));

  const boton = document.getElementById("btn-generar");
  let vista;
  try {
    vista = await conBotonOcupado(boton, "Calculando…", () =>
      apiFetch("/cronograma/generar", { method: "POST", body: JSON.stringify({ periodo, simular: true }) }),
    );
  } catch (err) {
    mostrarAviso(err.message, "error");
    return;
  }

  if (vista.por_crear === 0) {
    mostrarAviso(
      vista.ya_existian > 0
        ? `No hay nada por crear: los ${plural(vista.ya_existian, "vencimiento", "vencimientos")} de ${etiquetaPeriodo(periodo)} ya están registrados.`
        : "No hay clientes activos a los que les corresponda alguna de estas fechas.",
      "info",
    );
    return;
  }

  const partes = [
    `Se crearán ${plural(vista.por_crear, "vencimiento", "vencimientos")} para ${plural(vista.clientes, "cliente", "clientes")}, cada uno con su alerta ${Number(dias) === 0 ? "el mismo día" : `${plural(Number(dias), "día", "días")} antes`}.`,
  ];
  if (vista.ya_existian > 0) partes.push(`${plural(vista.ya_existian, "ya existe", "ya existen")} y no se repetirán.`);
  if (vista.sin_fecha.length > 0) partes.push(`Sin fecha en este período: ${resumenNombres(vista.sin_fecha)}.`);
  const acepto = await confirmar({
    titulo: `¿Generar los vencimientos de ${etiquetaPeriodo(periodo)}?`,
    mensaje: partes.join(" "),
    confirmar: "Generar",
    disparador,
  });
  if (!acepto) return;

  try {
    const r = await conBotonOcupado(boton, "Generando…", () =>
      apiFetch("/cronograma/generar", { method: "POST", body: JSON.stringify({ periodo, dias_anticipacion: Number(dias) }) }),
    );
    mostrarAviso(`Se crearon ${plural(r.creados, "vencimiento", "vencimientos")}. Ya aparecen en el Calendario tributario.`, "exito");
  } catch (err) {
    mostrarAviso(err.message, "error");
  }
}

document.getElementById("btn-generar").addEventListener("click", (e) => generarVencimientos(e.currentTarget));
document.getElementById("f-periodo").addEventListener("change", cargarCronograma);

document.getElementById("f-periodo").value = periodoAnterior();
cargarCronograma();
