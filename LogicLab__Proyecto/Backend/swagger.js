// Genera swagger-output.json a partir de las rutas de app.js.
// Uso: npm run swagger   (volver a correrlo cada vez que se agregue o cambie una ruta)
const fs = require("fs");
const path = require("path");
const swaggerAutogen = require("swagger-autogen")({ openapi: "3.0.0" });

const outputFile = "./swagger-output.json";
const endpointsFiles = ["./app.js"];

const doc = {
  info: {
    title: "LogicLab API – Restaurante Mangata",
    description:
      "API REST del sistema LogicLab (v1.0.2). Para las rutas con candado: " +
      "1) ejecuta POST /api/usuarios/login, 2) copia el token de la respuesta, " +
      "3) pulsa \"Authorize\" y pégalo.",
    version: "1.0.2"
  },
  servers: [
    { url: "http://localhost:5030", description: "Local (desarrollo)" }
  ],
  tags: [
    { name: "Usuarios", description: "Login, registro, recuperación de contraseña y gestión de usuarios" },
    { name: "Mesas", description: "Mesas, estado y códigos QR" },
    { name: "Platos", description: "Platos, categorías e imágenes" },
    { name: "Pedidos", description: "Pedidos, ítems, pagos y reembolsos" },
    { name: "Métodos de pago", description: "Métodos de pago disponibles" },
    { name: "Notificaciones", description: "Avisos para mesero y cocina" },
    { name: "Menú del día", description: "Publicación del menú del día por secciones" },
    { name: "PQRSF", description: "Peticiones, quejas, reclamos, sugerencias y felicitaciones" },
    { name: "Reportes", description: "Reporte de ventas" }
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" }
    }
  }
};

// Etiqueta de cada ruta según su prefijo.
const TAGS = [
  ["/api/usuarios", "Usuarios"], ["/api/tipos-documento", "Usuarios"],
  ["/api/mesas", "Mesas"],
  ["/api/platos", "Platos"], ["/api/categorias", "Platos"],
  ["/api/pedidos", "Pedidos"],
  ["/api/metodo-pago", "Métodos de pago"],
  ["/api/notificaciones", "Notificaciones"],
  ["/api/menu-dia", "Menú del día"],
  ["/api/pqrsf", "PQRSF"],
  ["/api/reportes", "Reportes"]
];

// Lee app.js para saber qué rutas piden token, cuáles son solo de administrador
// y cuáles aceptan token opcional (cliente sin cuenta o mesero).
function leerProteccion() {
  const codigo = fs.readFileSync(path.join(__dirname, "app.js"), "utf8");
  const reglas = {};
  const re = /app\.(get|post|put|delete)\(\s*['"]([^'"]+)['"]\s*,([^\n]*)\);/g;
  let m;
  while ((m = re.exec(codigo)) !== null) {
    const ruta = m[2].replace(/:(\w+)/g, "{$1}");
    reglas[`${m[1]} ${ruta}`] = {
      token: m[3].includes("verificarToken"),
      admin: m[3].includes("soloAdmin"),
      opcional: m[3].includes("authOpcional")
    };
  }
  return reglas;
}

swaggerAutogen(outputFile, endpointsFiles, doc).then(() => {
  const salida = JSON.parse(fs.readFileSync(outputFile, "utf8"));
  const reglas = leerProteccion();

  // Deja el documento en OpenAPI 3.0 (swagger-autogen lo genera en formato 2.0).
  salida.openapi = "3.0.0";
  for (const clave of ["swagger", "host", "basePath", "schemes", "consumes", "produces", "definitions"]) delete salida[clave];

  for (const [ruta, metodos] of Object.entries(salida.paths)) {
    const etiqueta = (TAGS.find(([prefijo]) => ruta.startsWith(prefijo)) || [null, "General"])[1];
    for (const [metodo, op] of Object.entries(metodos)) {
      op.tags = [etiqueta];

      // Formato OpenAPI 3: el cuerpo va en requestBody y los tipos dentro de schema.
      const params = op.parameters || [];
      const cuerpo = params.find((p) => p.in === "body");
      if (cuerpo) {
        op.requestBody = { required: true, content: { "application/json": { schema: cuerpo.schema || { type: "object" } } } };
      }
      op.parameters = params.filter((p) => p.in !== "body").map((p) => {
        if (p.type && !p.schema) { p.schema = { type: p.type }; delete p.type; }
        return p;
      });
      if (op.parameters.length === 0) delete op.parameters;
      if (!op.responses || Object.keys(op.responses).length === 0) op.responses = { 200: { description: "OK" } };
      if (ruta === "/api/platos/{id}/imagen" && metodo === "post") {
        op.requestBody = { required: true, content: { "multipart/form-data": { schema: { type: "object", properties: { imagen: { type: "string", format: "binary" } } } } } };
      }
      const r = reglas[`${metodo} ${ruta}`] || {};
      if (r.token) {
        op.security = [{ bearerAuth: [] }];
        op.description = r.admin ? "Requiere token de un Administrador." : "Requiere token (Mesero, Cocinero o Administrador).";
      } else if (r.opcional) {
        op.security = [{}, { bearerAuth: [] }];
        op.description = "Token opcional: la usa el cliente desde la mesa (sin cuenta) o el mesero con su token.";
      } else {
        op.description = "Pública, no requiere token.";
      }
    }
  }
  fs.writeFileSync(outputFile, JSON.stringify(salida, null, 2));
  console.log(`swagger-output.json actualizado: ${Object.keys(salida.paths).length} rutas.`);
});