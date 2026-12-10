// =====================================================================
//  CONFIGURACIÓN — es el único archivo que debes editar.
//  Mientras apiKey diga "PEGAR_AQUI", la app funciona en modo
//  VISTA PREVIA con datos de ejemplo guardados solo en tu navegador.
// =====================================================================

// 1) Firebase > Configuración del proyecto > General > Tus apps > App web
self.FIREBASE_CONFIG = {
  apiKey: "AIzaSyDBhsbVGh_K_ATWu1jg7Hx2qggvo5i5pZk",
  authDomain: "asistencia-asesores.firebaseapp.com",
  projectId: "asistencia-asesores",
  storageBucket: "asistencia-asesores.firebasestorage.app",
  messagingSenderId: "714659016979",
  appId: "1:714659016979:web:44f94522e27ae13ae4eae6"
};

// 2) Firebase > Configuración del proyecto > Cloud Messaging >
//    Configuración web > Certificados push web > "Generar par de claves"
self.VAPID_KEY = "BMeSY3I8tihrXCNOvsaVMxhPCxmeyf0esOo-5pT66zIIqeBcwNpgtUsDDSI5TGkGXQLSITiTP6g1sAqGh82_OZU";

// 3) Dominio interno: convierte el usuario (ej. "asesor1") en un
//    identificador de acceso (asesor1@asesores.app). No se envía ningún correo.
//    No lo cambies después de crear usuarios.
self.DOMINIO_USUARIOS = "asesores.app";

// 4) Mensajero de verificaciones inmediatas (Google Apps Script, ver la carpeta mensajero/).
//    Envía la notificación cuando el administrador pulsa «Verificar ahora».
self.MENSAJERO_URL = "https://script.google.com/macros/s/AKfycbxc0yUjUVYbjTq8aneSLpEy8Ai32HSo0yUWqFqQKCxrFZr6ku8QuXHuR1fRd4L24zCxTQ/exec";
