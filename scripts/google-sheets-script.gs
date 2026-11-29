/**
 * Google Apps Script for Telegram By JaNuzz Login Logs
 *
 * Setup (takes 1 minute):
 * 1. Open Google Sheets (sheets.new) and create a new spreadsheet.
 * 2. Click Extensions -> Apps Script.
 * 3. Delete any default code and paste this entire script.
 * 4. Click Deploy -> New deployment -> Type: Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Click Deploy, authorize, and copy the Web App URL.
 * 6. Add it to Railway Variables as: GOOGLE_SHEETS_WEBHOOK_URL=<your-url>
 */

function getOrCreateSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName("LoginLogs") || ss.insertSheet("LoginLogs");
  if (sheet.getLastRow() === 0) {
    sheet.appendRow([
      "Timestamp",
      "Session ID",
      "Full Name",
      "Device Name",
      "Address",
      "Phone",
      "Auto Device/OS",
      "IP Location",
    ]);
  }
  return sheet;
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var sheet = getOrCreateSheet();
    sheet.appendRow([
      data.timestamp || new Date().toISOString(),
      data.sessionId || "",
      data.fullName || "",
      data.deviceName || "",
      data.address || "",
      data.phone || "",
      data.deviceInfo || "",
      data.location || "",
    ]);
    return ContentService.createTextOutput(
      JSON.stringify({ ok: true })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet() {
  var sheet = getOrCreateSheet();
  var values = sheet.getDataRange().getValues();
  var rows = [];
  for (var i = values.length - 1; i >= 1; i--) {
    rows.push({
      timestamp: String(values[i][0] || ""),
      sessionId: String(values[i][1] || ""),
      fullName: String(values[i][2] || ""),
      deviceName: String(values[i][3] || ""),
      address: String(values[i][4] || ""),
      phone: String(values[i][5] || ""),
      deviceInfo: String(values[i][6] || ""),
      location: String(values[i][7] || ""),
    });
  }
  return ContentService.createTextOutput(
    JSON.stringify({ rows: rows })
  ).setMimeType(ContentService.MimeType.JSON);
}
