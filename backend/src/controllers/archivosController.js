// Subida y descarga de los archivos de los documentos de un expediente (ver utils/almacen.js para donde y como se guardan).
const express = require("express");
const pool = require("../config/db");
const { registrarAccion } = require("../utils/bitacora");
const { validarEnum, leerIdParam, primerError } = require("../utils/validaciones");
const almacen = require("../utils/almacen");
const log = require("../utils/log");

const TIPOS_DOCUMENTO = ["Declaracion", "Comprobante", "Contrato", "Otro"];
const NO_HABILITADA = "La subida de archivos no esta activada en este servidor (falta UPLOADS_DIR en la configuracion).";

// El cuerpo de la subida es el archivo tal cual (binario), no JSON. El limite de tamano sale de UPLOAD_MAX_MB.
function recibirArchivo(req, res, next) {
  const cfg = almacen.configuracion();
  if (!cfg.habilitada) return res.status(501).json({ mensaje: NO_HABILITADA });
  return express.raw({ type: () => true, limit: cfg.maxBytes })(req, res, next);
}

// POST /api/expedientes/:id/archivos?nombre=balance.pdf&tipo_documento=Declaracion      (cuerpo = el archivo)
async function subirArchivo(req, res) {
  const cfg = almacen.configuracion();
  const { id, error: errorId } = leerIdParam(req.params.id);
  if (errorId) return res.status(400).json({ mensaje: errorId });
  const nombre = almacen.limpiarNombre(req.query.nombre);
  const error = primerError(
    nombre ? null : "nombre es obligatorio (el nombre del archivo)",
    validarEnum(req.query.tipo_documento, "tipo_documento", TIPOS_DOCUMENTO)
  );
  if (error) return res.status(400).json({ mensaje: error });
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    return res.status(400).json({ mensaje: "Envie el archivo como cuerpo de la peticion (binario y no vacio)" });
  }
  const tipo = almacen.tipoPorContenido(req.body, nombre);
  if (!tipo) {
    return res.status(415).json({ mensaje: `Solo se aceptan archivos ${almacen.EXTENSIONES_ACEPTADAS}, y el contenido debe corresponder a la extension del nombre` });
  }

  let guardado = null;
  try {
    const [expediente] = await pool.query("SELECT 1 FROM expedientes WHERE id_expediente = ?", [id]);
    if (expediente.length === 0) return res.status(404).json({ mensaje: "El expediente no existe" });

    guardado = await almacen.guardar(cfg, req.body);
    const analisis = await almacen.analizar(cfg, guardado.ruta);
    if (analisis.estado === "infectado") {
      await almacen.borrar(cfg, guardado.nombre);
      log.warn("Archivo rechazado por el antivirus", null, { expediente: id });
      registrarAccion(req.usuario.id_usuario, "Archivo rechazado por el antivirus", `expediente:${id}`, { datos: { nombre_archivo: nombre } });
      return res.status(422).json({ mensaje: "El antivirus detecto una amenaza en el archivo; no se guardo." });
    }
    if (analisis.estado === "error") {
      await almacen.borrar(cfg, guardado.nombre);
      log.error("No se pudo analizar un archivo con el antivirus", new Error(analisis.detalle || "sin detalle"));
      return res.status(503).json({ mensaje: "No se pudo analizar el archivo con el antivirus; no se guardo. Intente de nuevo o avise al administrador." });
    }

    const [result] = await pool.query(
      `INSERT INTO documentos (id_expediente, nombre_archivo, tipo_documento, ruta_archivo, archivo_guardado, tipo_mime, tamano_bytes, sha256, id_usuario_subio)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, nombre, req.query.tipo_documento, `almacen:${guardado.nombre}`, guardado.nombre, tipo.mime, req.body.length, guardado.sha256, req.usuario.id_usuario]
    );
    registrarAccion(req.usuario.id_usuario, "Subida de archivo", `expediente:${id}`, {
      datos: { nombre_archivo: nombre, tipo_documento: req.query.tipo_documento, tamano_bytes: req.body.length, antivirus: analisis.estado },
    });
    return res.status(201).json({ id_documento: result.insertId, tamano_bytes: req.body.length, antivirus: analisis.estado });
  } catch (err) {
    if (guardado) await almacen.borrar(cfg, guardado.nombre);
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al guardar el archivo" });
  }
}

// GET /api/documentos/:id/archivo   -> descarga (siempre como adjunto; nunca se muestra dentro de la pagina)
async function descargarArchivo(req, res) {
  const cfg = almacen.configuracion();
  const { id, error } = leerIdParam(req.params.id);
  if (error) return res.status(400).json({ mensaje: error });
  if (!cfg.habilitada) return res.status(501).json({ mensaje: NO_HABILITADA });
  try {
    const [rows] = await pool.query("SELECT id_expediente, nombre_archivo, tipo_mime, archivo_guardado FROM documentos WHERE id_documento = ?", [id]);
    if (rows.length === 0) return res.status(404).json({ mensaje: "El documento no existe" });
    const d = rows[0];
    if (!almacen.nombreGuardadoValido(d.archivo_guardado)) {
      return res.status(404).json({ mensaje: "Este documento no tiene un archivo guardado (solo su referencia)" });
    }
    registrarAccion(req.usuario.id_usuario, "Descarga de archivo", `documento:${id}`, { datos: { nombre_archivo: d.nombre_archivo, expediente: d.id_expediente } });
    return res.download(almacen.rutaGuardada(cfg, d.archivo_guardado), d.nombre_archivo, { headers: { "Content-Type": d.tipo_mime || "application/octet-stream", "Cache-Control": "no-store" } }, (err) => {
      if (err && !res.headersSent) res.status(404).json({ mensaje: "El archivo ya no esta en el almacenamiento" });
    });
  } catch (err) {
    log.error("Error al atender la peticion", err);
    return res.status(500).json({ mensaje: "Error al descargar el archivo" });
  }
}

module.exports = { recibirArchivo, subirArchivo, descargarArchivo };
