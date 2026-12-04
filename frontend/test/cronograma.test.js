// Pantalla Cronograma de obligaciones: tabla agrupada, carga de fechas por digito, generar vencimientos y permisos.
const test = require("node:test");
const assert = require("node:assert/strict");
const { abrirPagina, esperarHasta, filas, botonesCon } = require("./helpers");

function periodoAnterior() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
const PERIODO = periodoAnterior();
const [ANIO, MES] = PERIODO.split("-");
const ETIQUETA = `${MES}/${ANIO}`;
const fecha = (dia) => {
  const d = new Date(Number(ANIO), Number(MES), dia); // mes siguiente al periodo
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const entradas = [
  { id_cronograma: 1, obligacion: "Declaracion mensual IGV-Renta", periodo: PERIODO, ultimo_digito: 0, fecha_vencimiento: fecha(14) },
  { id_cronograma: 2, obligacion: "Declaracion mensual IGV-Renta", periodo: PERIODO, ultimo_digito: 1, fecha_vencimiento: fecha(15) },
  { id_cronograma: 3, obligacion: "Declaracion mensual IGV-Renta", periodo: PERIODO, ultimo_digito: 2, fecha_vencimiento: fecha(15) },
  { id_cronograma: 4, obligacion: "Declaracion mensual IGV-Renta", periodo: PERIODO, ultimo_digito: 3, fecha_vencimiento: fecha(15) },
  { id_cronograma: 5, obligacion: "Planilla electronica (PLAME)", periodo: PERIODO, ultimo_digito: 1, fecha_vencimiento: fecha(16) },
];

async function abrirCronograma(rol = "Contador", extra = {}) {
  const p = await abrirPagina("pages/cronograma.html", { rol, rutas: { "GET /cronograma": entradas, ...extra } });
  await esperarHasta(() => filas(p.document, "tabla-cronograma").length > 0);
  return p;
}
// obligacion, ultimo digito y vence (la columna Clientes se prueba aparte)
const celdas = (p) => filas(p.document, "tabla-cronograma").map((f) => [0, 2, 3].map((i) => f.children[i].textContent));
const enviar = (p, id) => p.document.getElementById(id).dispatchEvent(new p.window.Event("submit", { cancelable: true }));
const errorDe = (p, id) => p.document.getElementById(`error-campo-${id}`)?.textContent;
const poner = (p, id, valor) => (p.document.getElementById(id).value = valor);
const dialogoAbierto = (p) => p.document.getElementById("dialogo-confirmar")?.classList.contains("open");

test("cronograma: el periodo por defecto es el mes anterior y la consulta lo usa", async () => {
  const p = await abrirCronograma();
  assert.equal(p.document.getElementById("f-periodo").value, PERIODO);
  assert.ok(p.llamadas.some((l) => l.metodo === "GET" && l.ruta === `/cronograma?periodo=${PERIODO}`));
});

test("cronograma: agrupa los digitos que comparten fecha en una fila y corrige las tildes al mostrar", async () => {
  const p = await abrirCronograma();
  const tabla = celdas(p);
  assert.deepEqual(
    tabla.map((c) => [c[0], c[1]]),
    [
      ["Declaración mensual IGV-Renta", "0"],
      ["Declaración mensual IGV-Renta", "1, 2 y 3"],
      ["Planilla electrónica (PLAME)", "1"],
    ],
  );
  assert.match(tabla[1][2], /^15 /, "la fecha va con su plazo debajo");
  assert.ok(filas(p.document, "tabla-cronograma")[1].querySelector(".fecha__plazo"));
});

test("cronograma: sin fechas para el periodo se explica como cargarlas", async () => {
  const p = await abrirPagina("pages/cronograma.html", { rol: "Contador", rutas: { "GET /cronograma": [] } });
  await esperarHasta(() => /No hay fechas cargadas/.test(p.document.getElementById("estado-cronograma").textContent));
  assert.match(p.document.getElementById("estado-cronograma").textContent, new RegExp(ETIQUETA.replace("/", "\\/")));
  assert.match(p.document.getElementById("estado-cronograma").textContent, /Cargar fechas/);
});

test("cronograma: el Asistente solo consulta (sin cargar, generar ni quitar)", async () => {
  const p = await abrirCronograma("Asistente");
  assert.equal(p.document.getElementById("btn-cargar").style.display, "none");
  assert.equal(p.document.getElementById("btn-generar").style.display, "none");
  assert.equal(botonesCon(p.document, "Quitar").length, 0);
});

test("cronograma: aparece en el menu lateral para todos los roles", async () => {
  for (const rol of ["Administrador", "Contador", "Asistente"]) {
    const p = await abrirCronograma(rol);
    const enlace = p.document.querySelector('#sidebar a[href="cronograma.html"]');
    assert.ok(enlace, rol);
    assert.equal(enlace.getAttribute("aria-current"), "page");
  }
});

// ---------- leerDigitos ----------
test("leerDigitos: acepta uno, varios, 'y' y rangos; rechaza lo demas con un mensaje claro", async () => {
  const p = await abrirCronograma();
  // Los arreglos nacen dentro de jsdom (otro "reino"): se pasan por JSON para compararlos con deepStrictEqual.
  const leer = (texto) => JSON.parse(JSON.stringify(p.window.leerDigitos(texto)));
  assert.deepEqual(leer("5"), { digitos: [5] });
  assert.deepEqual(leer("2, 3"), { digitos: [2, 3] });
  assert.deepEqual(leer("2 y 3"), { digitos: [2, 3] });
  assert.deepEqual(leer("4-6"), { digitos: [4, 5, 6] });
  assert.deepEqual(leer("4–6"), { digitos: [4, 5, 6] }, "con guion largo");
  assert.deepEqual(leer("9, 0-1, 1"), { digitos: [0, 1, 9] }, "ordena y no repite");
  assert.match(leer("").error, /al menos un dígito/);
  assert.match(leer("12").error, /no es un dígito/);
  assert.match(leer("a").error, /no es un dígito/);
  assert.match(leer("6-4").error, /al revés/);
  assert.equal(p.window.textoDigitos([2]), "2");
  assert.equal(p.window.textoDigitos([0, 1, 2]), "0, 1 y 2");
});

// ---------- Cargar fechas ----------
function abrirFormulario(p) {
  p.document.getElementById("btn-cargar").click();
  assert.ok(p.document.getElementById("modal-bg").classList.contains("open"));
}

test("cargar fechas: el formulario trae el periodo elegido y una fila; se pueden agregar y quitar filas", async () => {
  const p = await abrirCronograma();
  abrirFormulario(p);
  assert.equal(p.document.getElementById("cr_periodo").value, PERIODO);
  assert.equal(p.document.querySelectorAll("#filas-fechas .fila-fecha").length, 1);
  assert.equal(p.document.querySelector("#filas-fechas [data-quitar-fila]").hidden, true, "con una sola fila no se puede quitar");
  p.document.getElementById("btn-agregar-fila").click();
  p.document.getElementById("btn-agregar-fila").click();
  assert.equal(p.document.querySelectorAll("#filas-fechas .fila-fecha").length, 3);
  assert.equal(p.document.querySelector("#filas-fechas [data-quitar-fila]").hidden, false);
  assert.equal(p.document.getElementById("cr_digitos_2").getAttribute("aria-label"), "Dígitos del RUC de la fila 2");
  p.document.querySelectorAll("#filas-fechas [data-quitar-fila]")[1].click();
  assert.equal(p.document.querySelectorAll("#filas-fechas .fila-fecha").length, 2);
  assert.equal(p.document.getElementById("cr_digitos_1").getAttribute("aria-label"), "Dígitos del RUC de la fila 1");
  assert.equal(p.document.getElementById("cr_digitos_3").getAttribute("aria-label"), "Dígitos del RUC de la fila 2", "se renumeran");
});

test("cargar fechas: envia un objeto digito -> fecha con lo escrito en las filas", async () => {
  const p = await abrirCronograma("Contador", { "POST /cronograma": { guardadas: 4 } });
  abrirFormulario(p);
  poner(p, "cr_obligacion", "Declaración mensual IGV-Renta");
  poner(p, "cr_digitos_1", "0-1");
  poner(p, "cr_fecha_1", fecha(14));
  p.document.getElementById("btn-agregar-fila").click();
  poner(p, "cr_digitos_2", "2 y 3");
  poner(p, "cr_fecha_2", fecha(15));
  enviar(p, "form-cronograma");
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "POST"));
  const post = p.llamadas.find((l) => l.metodo === "POST");
  assert.equal(post.ruta, "/cronograma");
  assert.deepEqual(post.body, {
    obligacion: "Declaración mensual IGV-Renta",
    periodo: PERIODO,
    aplica_a: "Juridica",
    fechas: { 0: fecha(14), 1: fecha(14), 2: fecha(15), 3: fecha(15) },
  });
  await esperarHasta(() => !p.document.getElementById("modal-bg").classList.contains("open"));
  // despues de guardar se vuelve a leer la tabla
  await esperarHasta(() => p.llamadas.filter((l) => l.metodo === "GET" && l.ruta.startsWith("/cronograma")).length >= 2);
});

test("cargar fechas: cada error sale junto a su campo y no se envia nada", async () => {
  const p = await abrirCronograma("Contador", { "POST /cronograma": { guardadas: 1 } });
  abrirFormulario(p);
  enviar(p, "form-cronograma");
  assert.equal(errorDe(p, "cr_obligacion"), "Complete este campo.");
  assert.equal(p.document.activeElement.id, "cr_obligacion");

  poner(p, "cr_obligacion", "IGV");
  enviar(p, "form-cronograma");
  assert.match(errorDe(p, "cr_digitos_1"), /al menos un dígito/);
  assert.equal(errorDe(p, "cr_fecha_1"), "Complete este campo.");

  poner(p, "cr_digitos_1", "12");
  poner(p, "cr_fecha_1", `${ANIO}-${MES}-01`);
  p.document.getElementById("cr_periodo").value = PERIODO;
  // una fecha anterior al periodo
  poner(p, "cr_fecha_1", `${Number(ANIO) - 1}-01-15`);
  enviar(p, "form-cronograma");
  assert.match(errorDe(p, "cr_digitos_1"), /no es un dígito/);
  assert.equal(errorDe(p, "cr_fecha_1"), "La fecha no puede ser anterior al período.");
  assert.equal(p.document.getElementById("cr_digitos_1").getAttribute("aria-invalid"), "true");
  assert.ok(!p.llamadas.some((l) => l.metodo === "POST"));
});

test("cargar fechas: un digito repetido en dos filas se avisa en la segunda", async () => {
  const p = await abrirCronograma("Contador", { "POST /cronograma": { guardadas: 1 } });
  abrirFormulario(p);
  poner(p, "cr_obligacion", "IGV");
  poner(p, "cr_digitos_1", "1-3");
  poner(p, "cr_fecha_1", fecha(15));
  p.document.getElementById("btn-agregar-fila").click();
  poner(p, "cr_digitos_2", "3");
  poner(p, "cr_fecha_2", fecha(16));
  enviar(p, "form-cronograma");
  assert.equal(errorDe(p, "cr_digitos_1"), undefined);
  assert.match(errorDe(p, "cr_digitos_2"), /dígito 3 ya está en otra fila/);
  assert.ok(!p.llamadas.some((l) => l.metodo === "POST"));
});

test("cargar fechas: un periodo mal escrito se avisa en su campo", async () => {
  const p = await abrirCronograma();
  abrirFormulario(p);
  poner(p, "cr_obligacion", "IGV");
  poner(p, "cr_periodo", "");
  poner(p, "cr_digitos_1", "1");
  poner(p, "cr_fecha_1", fecha(15));
  enviar(p, "form-cronograma");
  assert.equal(errorDe(p, "cr_periodo"), "Complete este campo.");
});

test("cargar fechas: si la API responde un error, se muestra en el formulario y el dialogo sigue abierto", async () => {
  const p = await abrirCronograma("Contador", {
    "POST /cronograma": { __status: 400, cuerpo: { mensaje: "obligacion no puede superar 100 caracteres" } },
  });
  abrirFormulario(p);
  poner(p, "cr_obligacion", "IGV");
  poner(p, "cr_digitos_1", "1");
  poner(p, "cr_fecha_1", fecha(15));
  enviar(p, "form-cronograma");
  await esperarHasta(() => p.document.getElementById("error-cronograma").textContent !== "");
  assert.equal(p.document.getElementById("error-cronograma").textContent, "obligacion no puede superar 100 caracteres");
  assert.ok(p.document.getElementById("modal-bg").classList.contains("open"));
  assert.equal(p.document.getElementById("btn-guardar-cronograma").disabled, false);
});

// ---------- Quitar ----------
test("quitar: pide confirmacion y borra solo las fechas de esa fila", async () => {
  const p = await abrirCronograma("Administrador", { "DELETE /cronograma": { eliminadas: 3 } });
  botonesCon(p.document, "Quitar")[1].click(); // fila "1, 2 y 3"
  await esperarHasta(() => dialogoAbierto(p));
  assert.match(p.document.getElementById("dialogo-confirmar-texto").textContent, /dígitos 1, 2 y 3/);
  assert.match(p.document.getElementById("dialogo-confirmar-texto").textContent, /no se borran/);
  assert.ok(!p.llamadas.some((l) => l.metodo === "DELETE"), "no borra antes de confirmar");
  p.document.getElementById("dialogo-confirmar-ok").click();
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "DELETE"));
  const q = new URL(`http://x${p.llamadas.find((l) => l.metodo === "DELETE").ruta}`);
  assert.equal(
    q.searchParams.get("obligacion"),
    "Declaracion mensual IGV-Renta",
    "se envia el valor guardado, no el corregido para mostrar",
  );
  assert.equal(q.searchParams.get("periodo"), PERIODO);
  assert.equal(q.searchParams.get("fecha"), fecha(15));
  assert.equal(q.searchParams.get("aplica_a"), "Juridica");
});

test("quitar: cancelar no borra nada", async () => {
  const p = await abrirCronograma("Contador", { "DELETE /cronograma": { eliminadas: 1 } });
  botonesCon(p.document, "Quitar")[0].click();
  await esperarHasta(() => dialogoAbierto(p));
  p.document.querySelector("#dialogo-confirmar [data-cerrar-dialogo]").click();
  await esperarHasta(() => !dialogoAbierto(p));
  assert.ok(!p.llamadas.some((l) => l.metodo === "DELETE"));
});

// ---------- Generar vencimientos ----------
const vista = { simulado: true, por_crear: 5, ya_existian: 2, clientes: 3, obligaciones: 2, sin_fecha: [] };

async function generar(p) {
  p.document.getElementById("btn-generar").click();
}
const generarLlamadas = (p) => p.llamadas.filter((l) => l.metodo === "POST" && l.ruta === "/cronograma/generar");

test("generar: primero calcula (simular), muestra el resumen y solo crea tras confirmar", async () => {
  const p = await abrirCronograma("Contador", {
    "POST /cronograma/generar": (opts) => (JSON.parse(opts.body).simular ? vista : { simulado: false, creados: 5, ya_existian: 2 }),
  });
  poner(p, "f-dias", "3");
  generar(p);
  await esperarHasta(() => dialogoAbierto(p));
  const texto = p.document.getElementById("dialogo-confirmar-texto").textContent;
  assert.match(
    p.document.getElementById("dialogo-confirmar-titulo").textContent,
    new RegExp(`vencimientos de ${ETIQUETA.replace("/", "\\/")}`),
  );
  assert.match(texto, /Se crearán 5 vencimientos para 3 clientes/);
  assert.match(texto, /3 días antes/);
  assert.match(texto, /2 ya existen y no se repetirán/);
  assert.deepEqual(
    generarLlamadas(p).map((l) => l.body),
    [{ periodo: PERIODO, simular: true }],
    "hasta confirmar solo se simula",
  );
  p.document.getElementById("dialogo-confirmar-ok").click();
  await esperarHasta(() => generarLlamadas(p).length === 2);
  assert.deepEqual(generarLlamadas(p)[1].body, { periodo: PERIODO, dias_anticipacion: 3 });
  await esperarHasta(() => /Se crearon 5 vencimientos/.test(document_avisos(p)));
});

function document_avisos(p) {
  return p.document.body.textContent;
}

test("generar: cancelar el resumen no crea nada", async () => {
  const p = await abrirCronograma("Contador", { "POST /cronograma/generar": vista });
  generar(p);
  await esperarHasta(() => dialogoAbierto(p));
  p.document.querySelector("#dialogo-confirmar [data-cerrar-dialogo]").click();
  await esperarHasta(() => !dialogoAbierto(p));
  assert.equal(generarLlamadas(p).length, 1);
});

test("generar: avisa que clientes quedan sin fecha en el periodo", async () => {
  const sinFecha = [1, 2, 3, 4, 5].map((i) => ({ id_cliente: i, razon_social_nombres: `Merceria ${i}`, ultimo_digito: i }));
  const p = await abrirCronograma("Contador", { "POST /cronograma/generar": { ...vista, ya_existian: 0, sin_fecha: sinFecha } });
  generar(p);
  await esperarHasta(() => dialogoAbierto(p));
  const texto = p.document.getElementById("dialogo-confirmar-texto").textContent;
  assert.match(
    texto,
    /Sin fecha en este período: Mercería 1 \(termina en 1\); Mercería 2 \(termina en 2\); Mercería 3 \(termina en 3\) y 2 más/,
  );
  assert.doesNotMatch(texto, /ya existe/);
});

test("generar: si todo ya existe, lo dice y no pide confirmacion", async () => {
  const p = await abrirCronograma("Contador", {
    "POST /cronograma/generar": { ...vista, por_crear: 0, ya_existian: 4, clientes: 0, obligaciones: 0 },
  });
  generar(p);
  await esperarHasta(() => /No hay nada por crear/.test(document_avisos(p)));
  assert.equal(dialogoAbierto(p), undefined);
  assert.equal(generarLlamadas(p).length, 1);
});

test("generar: sin fechas cargadas pide cargarlas primero y no llama a la API", async () => {
  const p = await abrirPagina("pages/cronograma.html", {
    rol: "Contador",
    rutas: { "GET /cronograma": [], "POST /cronograma/generar": vista },
  });
  await esperarHasta(() => /No hay fechas cargadas/.test(p.document.getElementById("estado-cronograma").textContent));
  generar(p);
  await esperarHasta(() => /Primero cargue las fechas/.test(document_avisos(p)));
  assert.equal(generarLlamadas(p).length, 0);
});

test("generar: los dias de anticipacion invalidos se avisan en su campo", async () => {
  const p = await abrirCronograma("Contador", { "POST /cronograma/generar": vista });
  poner(p, "f-dias", "500");
  generar(p);
  assert.equal(errorDe(p, "f-dias"), "Escriba un número de 0 a 365.");
  assert.equal(generarLlamadas(p).length, 0);
});

test("generar: 0 dias se envia como 0 (avisar el mismo dia)", async () => {
  const p = await abrirCronograma("Contador", {
    "POST /cronograma/generar": (opts) => (JSON.parse(opts.body).simular ? vista : { creados: 5, ya_existian: 2 }),
  });
  poner(p, "f-dias", "0");
  generar(p);
  await esperarHasta(() => dialogoAbierto(p));
  assert.match(p.document.getElementById("dialogo-confirmar-texto").textContent, /el mismo día/);
  p.document.getElementById("dialogo-confirmar-ok").click();
  await esperarHasta(() => generarLlamadas(p).length === 2);
  assert.equal(generarLlamadas(p)[1].body.dias_anticipacion, 0);
});

test("generar: un error de la API al calcular se muestra y no abre el dialogo", async () => {
  const p = await abrirCronograma("Contador", {
    "POST /cronograma/generar": { __status: 500, cuerpo: { mensaje: "Error al generar los vencimientos del cronograma" } },
  });
  generar(p);
  await esperarHasta(() => /Error al generar/.test(document_avisos(p)));
  assert.equal(dialogoAbierto(p), undefined);
  assert.equal(p.document.getElementById("btn-generar").disabled, false);
});

// ---------- Personas naturales ----------
test("personas naturales: se cargan aparte, se muestran en su propia fila y se quitan con su tipo", async () => {
  const conNaturales = [
    ...entradas,
    {
      id_cronograma: 6,
      obligacion: "Declaracion mensual IGV-Renta",
      periodo: PERIODO,
      aplica_a: "Natural",
      ultimo_digito: 0,
      fecha_vencimiento: fecha(20),
    },
  ];
  const p = await abrirPagina("pages/cronograma.html", {
    rol: "Contador",
    rutas: { "GET /cronograma": conNaturales, "POST /cronograma": { guardadas: 1 }, "DELETE /cronograma": { eliminadas: 1 } },
  });
  await esperarHasta(() => filas(p.document, "tabla-cronograma").length > 0);
  const tipos = filas(p.document, "tabla-cronograma").map((f) => f.children[1].textContent);
  assert.deepEqual(tipos, ["Empresas", "Empresas", "Personas naturales", "Empresas"], "las entradas sin tipo cuentan como empresas");
  assert.equal(p.document.getElementById("cr_aplica_a").value, "Juridica", "por defecto empresas");

  abrirFormulario(p);
  poner(p, "cr_obligacion", "Declaración mensual IGV-Renta");
  poner(p, "cr_aplica_a", "Natural");
  poner(p, "cr_digitos_1", "0");
  poner(p, "cr_fecha_1", fecha(20));
  enviar(p, "form-cronograma");
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "POST"));
  assert.equal(p.llamadas.find((l) => l.metodo === "POST").body.aplica_a, "Natural");

  botonesCon(p.document, "Quitar")[2].click(); // la fila de personas naturales
  await esperarHasta(() => dialogoAbierto(p));
  assert.match(p.document.getElementById("dialogo-confirmar-texto").textContent, /personas naturales/);
  p.document.getElementById("dialogo-confirmar-ok").click();
  await esperarHasta(() => p.llamadas.some((l) => l.metodo === "DELETE"));
  assert.equal(new URL(`http://x${p.llamadas.find((l) => l.metodo === "DELETE").ruta}`).searchParams.get("aplica_a"), "Natural");
});

test("cargar fechas: avisa cuantos vencimientos ya generados se movieron a la fecha corregida", async () => {
  const p = await abrirCronograma("Contador", { "POST /cronograma": { guardadas: 1, vencimientos_actualizados: 3 } });
  abrirFormulario(p);
  poner(p, "cr_obligacion", "Declaración mensual IGV-Renta");
  poner(p, "cr_digitos_1", "1");
  poner(p, "cr_fecha_1", fecha(18));
  enviar(p, "form-cronograma");
  await esperarHasta(() => /Se actualizó la fecha de 3 vencimientos ya generados/.test(p.document.body.textContent));
});
