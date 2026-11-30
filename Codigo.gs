// ===================== CONFIGURACIÓN 2026 =====================
const CONFIG = {
  hoja: "Base de datos",
  remitente: "Dirección de Extensión y Proyección Social",
  // Asuntos (al recordatorio se le antepone prefijoRecordatorio)
  asunto: "Abraza la Navidad con Uniguajira: hoy te invito a donar un regalo",
  asuntoGenerico: "Abraza la Navidad con Uniguajira: te invitamos a donar un regalo",
  prefijoRecordatorio: "Recordatorio: ",
  // Las fechas ya están en las imágenes (abajo.jpg / abajo_generico.jpg);
  // aquí solo se usan para la versión en texto plano
  fechaLimite: "30 de noviembre de 2026",          // con niño asignado
  fechaLimiteGenerico: "4 de diciembre de 2026",   // sin niño asignado (por rango de edad)
  lugarEntrega: "Dirección de Extensión y Proyección Social (Bloque Administrativo B Cristóbal Fonseca Siosi) " +
                "o Emisora institucional Uniguajira Estéreo (Calle 8 # 10-140)",
  // Carpeta pública con los cortes del diseño (arriba.jpg, medio.jpg, abajo.jpg, abajo_generico.jpg)
  imgBase: "https://raw.githubusercontent.com/selpeca/uniguajira_navidad/main/img/2026/",
  colEnvio: 9,                  // Columna I: Fecha último envío (o error)
  tiempoMaximoMs: 5 * 60 * 1000 // Se detiene antes del límite de 6 min de Apps Script
};

// Tipos de fila
const TIPO = {
  NINO: "nino",           // Niño asignado: EDAD (C) con dato      -> template.html
  GENERICO: "generico",   // Sin niño: EDAD (C) vacía, rango en B -> template_generico.html
  SIN_DATOS: "sin_datos"  // Ni niño ni rango en B
};

// ===================== FORMATO DE DATOS =====================
// "PAULIMAR ISABEL JUSAYU" -> "Paulimar Isabel Jusayu"
function formatearNombre(texto) {
  const minusculas = ["de", "del", "la", "las", "los", "y"];
  return String(texto || "").trim().toLowerCase().split(/\s+/)
    .map((p, i) => (i > 0 && minusculas.indexOf(p) >= 0) ? p : p.charAt(0).toUpperCase() + p.slice(1))
    .join(" ");
}

// GENERO "NIÑA"/"NIÑO" (también F/M) + EDAD "1 AÑO" / 7 -> "una niña de 1 año"
function describirNino(genero, edad) {
  const g = String(genero || "").trim().toUpperCase();
  const esNina = g.indexOf("NIÑA") === 0 || g.indexOf("NINA") === 0 || g.charAt(0) === "F";
  let e = String(edad || "").trim().toLowerCase();
  if (/^\d+$/.test(e)) e += (e === "1" ? " año" : " años");
  return (esNina ? "una niña" : "un niño") + (e ? " de " + e : "");
}

// "Niño de 1 a 3 años" -> "un niño de 1 a 3 años"; "Niña de 4 a 6 años" -> "una niña de 4 a 6 años"
function describirRegalo(rango) {
  let r = String(rango || "").trim();
  r = r.charAt(0).toLowerCase() + r.slice(1);
  if (/^niña/.test(r)) return "una " + r;
  if (/^niñ/.test(r))  return "un " + r;
  return "un niño o niña de " + r;
}

function tipoDeFila(row) {
  const nino = String(row[1] || "").trim(); // B
  const edad = String(row[2] || "").trim(); // C
  if (!nino) return TIPO.SIN_DATOS;
  return edad ? TIPO.NINO : TIPO.GENERICO;
}

function esDeHoy(valor) {
  if (!(valor instanceof Date)) return false;
  const hoy = new Date();
  return valor.getFullYear() === hoy.getFullYear() &&
         valor.getMonth() === hoy.getMonth() &&
         valor.getDate() === hoy.getDate();
}

// ===================== ENVÍOS MASIVOS =====================

// Invitación a todas las filas que aún no la han recibido (columna I sin fecha). Ambos tipos.
function enviarCorreosNavidad() {
  return recorrerHoja(row => !(row[CONFIG.colEnvio - 1] instanceof Date), false);
}

// Recordatorio a quienes tienen niño asignado y aún no registran donación (columna G vacía)
function enviarRecordatoriosConNino() {
  return recorrerHoja(row => tipoDeFila(row) === TIPO.NINO && !esDeHoy(row[CONFIG.colEnvio - 1]), true);
}

// Recordatorio a quienes NO tienen niño asignado (rango de edad) y aún no registran donación
function enviarRecordatoriosGenericos() {
  return recorrerHoja(row => tipoDeFila(row) === TIPO.GENERICO && !esDeHoy(row[CONFIG.colEnvio - 1]), true);
}

/**
 * Recorre la hoja y envía a las filas que cumplan el filtro.
 * En recordatorios se saltan las filas con envío de HOY: si la ejecución se corta
 * por tiempo, al volver a ejecutarla continúa sin repetir.
 */
function recorrerHoja(filtro, esRecordatorio) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(CONFIG.hoja);
  const data = sheet.getDataRange().getValues();
  const inicio = Date.now();
  let enviados = 0;

  // Remover encabezado
  data.shift();

  for (let i = 0; i < data.length; i++) {
    const row = data[i];
    const rowNumber = i + 2;

    if (!filtro(row)) continue;

    // Cupo diario de Gmail
    if (MailApp.getRemainingDailyQuota() < 1) {
      Logger.log("Cupo diario agotado. Continúa mañana desde la fila " + rowNumber);
      break;
    }

    // Tiempo de ejecución: al volver a ejecutar continúa donde quedó
    if (Date.now() - inicio > CONFIG.tiempoMaximoMs) {
      Logger.log("Tiempo límite alcanzado en la fila " + rowNumber + ". Ejecuta de nuevo para continuar.");
      break;
    }

    if (procesarEnvio(sheet, row, rowNumber, esRecordatorio)) enviados++;
  }
  Logger.log((esRecordatorio ? "Recordatorios" : "Invitaciones") + " enviados: " + enviados);
  return enviados;
}

// ===================== ENVÍO POR FILA =====================
function enviarCorreoIndividual(numeroFila, esRecordatorio) {
  const sheet = SpreadsheetApp.getActive().getSheetByName(CONFIG.hoja);
  const row = sheet.getRange(numeroFila, 1, 1, sheet.getLastColumn()).getValues()[0];

  return procesarEnvio(sheet, row, numeroFila, !!esRecordatorio);
}

/**
 * Envía la invitación (o recordatorio) de una fila. Devuelve true si se envió.
 * Elige la plantilla según la columna EDAD (C):
 *   - con dato  -> template.html          (niño asignado)
 *   - vacía     -> template_generico.html (rango de edad en NIÑO/A)
 */
function procesarEnvio(sheet, row, rowNumber, esRecordatorio) {

  const comunidad         = row[0]; // A
  const nombreNino        = row[1]; // B: nombre del niño, o rango ("Niño de 1 a 3 años") si no hay niño asignado
  const edad              = row[2]; // C: EDAD (ej. "1 AÑO"); VACÍA = sin niño asignado
  const sexo              = row[3]; // D: GENERO (NIÑA / NIÑO)
  const nombreFuncionario = row[4]; // E
  const correoFuncionario = row[5]; // F
  const medio             = row[6]; // G: si tiene valor (regalo, transferencia, NO ENVIAR CORREO...) NO se envía

  // Validación mínima
  if (!correoFuncionario || medio) return false;

  const tipo = tipoDeFila(row);
  if (tipo === TIPO.SIN_DATOS) {
    sheet.getRange(rowNumber, CONFIG.colEnvio).setValue("SIN NIÑO NI RANGO DE EDAD");
    return false;
  }

  const funcionario = formatearNombre(nombreFuncionario);
  let template, asunto, textoPlano;

  if (tipo === TIPO.NINO) {
    const nino        = formatearNombre(nombreNino);
    const comunidadTx = formatearNombre(comunidad);
    const descripcion = describirNino(sexo, edad);

    template = HtmlService.createTemplateFromFile("template.html");
    template.nombreNino  = nino;
    template.descripcion = descripcion;
    template.comunidad   = comunidadTx;
    asunto = CONFIG.asunto;

    textoPlano =
      "¡Hola, " + funcionario + "!\n\n" +
      "Mi nombre es " + nino + ". Soy " + descripcion + " y hago parte de la comunidad " + comunidadTx + ".\n" +
      "¡Hoy te invito a donar un regalo y despertar una sonrisa!\n\n" +
      "Fecha límite de entrega: " + CONFIG.fechaLimite + "\n";

  } else { // TIPO.GENERICO
    const regalo = describirRegalo(nombreNino);

    template = HtmlService.createTemplateFromFile("template_generico.html");
    template.regalo = regalo;
    asunto = CONFIG.asuntoGenerico;

    textoPlano =
      "¡Hola, " + funcionario + "!\n\n" +
      "En esta ocasión, te invitamos a donar un regalo pensado especialmente para " + regalo + ".\n" +
      "¡Hoy te invito a donar un regalo y despertar una sonrisa!\n\n" +
      "Fecha límite de entrega: " + CONFIG.fechaLimiteGenerico + "\n";
  }

  template.imgBase           = CONFIG.imgBase;
  template.nombreFuncionario = funcionario;
  const mensaje = template.evaluate().getContent();

  textoPlano += "Lugar de entrega: " + CONFIG.lugarEntrega + "\n\n" +
                CONFIG.remitente + " - Universidad de La Guajira";
  if (esRecordatorio) asunto = CONFIG.prefijoRecordatorio + asunto;

  try {
    GmailApp.sendEmail(
      correoFuncionario,
      asunto,
      textoPlano,
      {
        htmlBody: mensaje,
        name: CONFIG.remitente
      }
    );

    // Registrar fecha/hora de envío en columna I (columna 9)
    sheet.getRange(rowNumber, CONFIG.colEnvio).setValue(new Date());
    return true;

  } catch (error) {
    sheet.getRange(rowNumber, CONFIG.colEnvio).setValue("ERROR: " + error);
    return false;
  }
}

// ===================== AGRADECIMIENTO (se conserva para después del evento) =====================
function enviarAgradecimientos() {
  const ss = SpreadsheetApp.getActive();
  const sheet = ss.getSheetByName(CONFIG.hoja);
  const data = sheet.getDataRange().getValues();

  // Remover encabezado
  data.shift();

  data.forEach((row, index) => {
    procesarAgradecimiento(sheet, row, index + 2);
  });
}

function procesarAgradecimiento(sheet, row, rowNumber) {

  const nombreFuncionario = row[4];
  const correoFuncionario = row[5];

  // Validación mínima
  if (!correoFuncionario) return;

  const template = HtmlService.createTemplateFromFile("template_agradecimiento.html");
  template.nombreFuncionario = nombreFuncionario;

  const mensaje = template.evaluate().getContent();

  try {
    GmailApp.sendEmail(
      correoFuncionario,
      "Agradecimiento – Campaña “Desde Uniguajira, una Navidad para compartir y sonreír”  ",
      "",
      {
        htmlBody: mensaje,
        name: "Dirección de Extensión y Proyección Social"
      }
    );

    // Registrar fecha/hora de envío en columna I (columna 9)
    sheet.getRange(rowNumber, 9).setValue(new Date());

  } catch (error) {
    sheet.getRange(rowNumber, 9).setValue("ERROR: " + error);
  }
}

// ===================== MENÚ =====================
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu("📨 Envíos")
    .addItem("Enviar invitación de esta fila", "enviarCorreoMenu")
    .addItem("Enviar recordatorio de esta fila", "enviarRecordatorioMenu")
    .addSeparator()
    .addItem("Enviar invitaciones pendientes (masivo)", "enviarCorreosNavidadMenu")
    .addItem("Recordatorio masivo: con niño asignado", "recordatorioConNinoMenu")
    .addItem("Recordatorio masivo: sin niño (por edad)", "recordatorioGenericoMenu")
    .addToUi();
}

function filaSeleccionada() {
  const fila = SpreadsheetApp.getActiveSheet().getActiveCell().getRow();
  if (fila === 1) {
    SpreadsheetApp.getUi().alert("Selecciona una fila válida.");
    return null;
  }
  return fila;
}

function enviarCorreoMenu() {
  const fila = filaSeleccionada();
  if (fila) enviarCorreoIndividual(fila, false);
}

function enviarRecordatorioMenu() {
  const fila = filaSeleccionada();
  if (fila) enviarCorreoIndividual(fila, true);
}

function confirmarYEjecutar(titulo, mensaje, fn) {
  const ui = SpreadsheetApp.getUi();
  if (ui.alert(titulo, mensaje, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  const enviados = fn();
  ui.alert(titulo, "Correos enviados en esta ejecución: " + enviados +
           "\nSi quedaron pendientes (límite de 5 min), ejecútalo de nuevo.", ui.ButtonSet.OK);
}

function enviarCorreosNavidadMenu() {
  confirmarYEjecutar("Envío masivo",
    "Se enviará la invitación a todas las filas sin fecha en la columna I " +
    "(con niño asignado y sin niño asignado). ¿Continuar?",
    enviarCorreosNavidad);
}

function recordatorioConNinoMenu() {
  confirmarYEjecutar("Recordatorio: con niño asignado",
    "Se enviará un recordatorio a quienes tienen niño asignado y no tienen nada en la columna Medio. ¿Continuar?",
    enviarRecordatoriosConNino);
}

function recordatorioGenericoMenu() {
  confirmarYEjecutar("Recordatorio: sin niño (por edad)",
    "Se enviará un recordatorio a quienes NO tienen niño asignado (EDAD vacía) y no tienen nada en la columna Medio. ¿Continuar?",
    enviarRecordatoriosGenericos);
}
