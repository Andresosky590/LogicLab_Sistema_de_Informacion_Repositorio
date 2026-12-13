// Pruebas de caja gris del flujo completo de un pedido:
// crear -> tomar -> cocina -> listo -> pagar -> entregar, más ítems, cancelación y reembolso.
// Además de la respuesta de la API, se revisa directamente la base de datos.
jest.mock("../../services/emailService");

const request = require("supertest");
const bcrypt = require("bcrypt");
const app = require("../../app");
const pool = require("../../config/db");
const { conectar, crearUsuariosPrueba, borrarUsuariosPrueba, USUARIOS, PASSWORD } = require("../helpers/bd");

// Marca que llevan todos los ítems de prueba, para poder borrarlos al final
const NOTA = "Prueba automática";

// Usuarios extra que solo necesita esta suite (mismo dominio @logiclab.test)
const COCINERO = "cocinero.prueba@logiclab.test";
const MESERO2 = "mesero2.prueba@logiclab.test";

let cx, tokenMesero, tokenMesero2, tokenCocinero, tokenAdmin;
let idMesero, mesa, mesaOriginal, platos, efectivo, nequi;

// Inicia sesión por la API y devuelve el token
const tokenDe = async (email) =>
    (await request(app).post("/api/usuarios/login").send({ email, password: PASSWORD })).body.token;

const auth = (token) => ({ Authorization: `Bearer ${token}` });

// Consulta directa a la BD: el pedido con su estado en texto
const pedido = async (id) => {
    const [rows] = await cx.query(
        `SELECT p.*, ep.NombreEstado
           FROM pedidos p JOIN estados_pedido ep ON ep.id_Estado = p.id_Estado
          WHERE p.id_Pedidos = ?`, [id]);
    return rows[0];
};

const detalles = async (id) =>
    (await cx.query("SELECT * FROM detalle_pedidos WHERE id_Pedidos = ? ORDER BY id_Detalle_Pedidos", [id]))[0];

// Ítem con el formato que manda la app (precioFinal = precio x cantidad)
const item = (plato, cantidad = 1) => ({
    idPlato: plato.id_Platos,
    nombrePlato: plato.NombrePlato,
    cantidadPedido: cantidad,
    precioFinal: plato.Precio * cantidad,
    idCategoria: plato.id_Categoria,
    notasEspeciales: NOTA
});

// Pedido como lo hace el cliente desde el QR (sin iniciar sesión)
const crearPedidoCliente = async (items) => {
    const total = items.reduce((s, i) => s + i.precioFinal, 0);
    const r = await request(app).post("/api/pedidos/crear")
        .send({ idMesa: mesa.id_Mesas, totalPagar: total, items });
    expect(r.status).toBe(201);
    return r.body.idPedido;
};

// Borra los pedidos de prueba (los que tienen la nota o un usuario de prueba)
const borrarPedidosPrueba = async () => {
    const [rows] = await cx.query(
        `SELECT DISTINCT p.id_Pedidos
           FROM pedidos p
           LEFT JOIN detalle_pedidos d ON d.id_Pedidos = p.id_Pedidos
           LEFT JOIN usuarios_restaurante u ON u.id_Usuarios_Restaurante = p.id_Usuarios_Restaurante
          WHERE d.NotasEspeciales = ? OR u.Email LIKE '%@logiclab.test'`, [NOTA]);
    const ids = rows.map(r => r.id_Pedidos);
    if (ids.length === 0) return;
    await cx.query("DELETE FROM detalle_pedidos WHERE id_Pedidos IN (?)", [ids]);
    await cx.query("DELETE FROM mesas_pedidos WHERE id_Pedidos IN (?)", [ids]);
    await cx.query("DELETE FROM pedidos WHERE id_Pedidos IN (?)", [ids]);
};

beforeAll(async () => {
    cx = await conectar();
    await borrarPedidosPrueba(); // por si quedó algo de una ejecución anterior
    await crearUsuariosPrueba(cx);

    const hash = await bcrypt.hash(PASSWORD, 10);
    await cx.query(
        `INSERT INTO usuarios_restaurante
            (Nombre, Apellido, Email, Contraseña_hash, id_Tipo_Documento, id_Roles_Usuarios, Estado)
         VALUES ('Cocinero', 'Prueba', ?, ?, 1, 2, 'activo'), ('Lucía', 'Prueba', ?, ?, 1, 1, 'activo')`,
        [COCINERO, hash, MESERO2, hash]
    );

    tokenMesero = await tokenDe(USUARIOS.mesero.email);
    tokenMesero2 = await tokenDe(MESERO2);
    tokenCocinero = await tokenDe(COCINERO);
    tokenAdmin = await tokenDe(USUARIOS.admin.email);

    [[{ id_Usuarios_Restaurante: idMesero }]] = await cx.query(
        "SELECT id_Usuarios_Restaurante FROM usuarios_restaurante WHERE Email = ?", [USUARIOS.mesero.email]);

    // Datos reales de la BD: una mesa activa, dos platos y los métodos de pago
    [[mesa]] = await cx.query("SELECT * FROM mesas WHERE Activo = 1 ORDER BY id_Mesas LIMIT 1");
    mesaOriginal = { Estado: mesa.Estado, OcupadaDesde: mesa.OcupadaDesde, Personas: mesa.Personas };
    [platos] = await cx.query(
        "SELECT * FROM platos WHERE Activo = 1 AND Disponible = 'Disponible' ORDER BY id_Platos LIMIT 2");
    [[efectivo]] = await cx.query("SELECT * FROM metodo_pago WHERE NombreMetodo = 'Efectivo'");
    [[nequi]] = await cx.query("SELECT * FROM metodo_pago WHERE NombreMetodo = 'Nequi' AND Disponible_Online = 1");
});

afterAll(async () => {
    await borrarPedidosPrueba();
    // Deja la mesa como estaba antes de las pruebas
    await cx.query("UPDATE mesas SET Estado = ?, OcupadaDesde = ?, Personas = ? WHERE id_Mesas = ?",
        [mesaOriginal.Estado, mesaOriginal.OcupadaDesde, mesaOriginal.Personas, mesa.id_Mesas]);
    await borrarUsuariosPrueba(cx);
    await cx.end();
    if (pool && typeof pool.end === "function") {
        await pool.end();
    }
});

describe("Crear pedido", () => {
    test("PE-01 el cliente crea un pedido desde el QR sin iniciar sesión -> 201", async () => {
        const id = await crearPedidoCliente([item(platos[0], 2), item(platos[1])]);

        const p = await pedido(id);
        expect(p.NombreEstado).toBe("pendiente");
        expect(p.EstadoPago).toBe("pendiente");
        expect(p.id_Usuarios_Restaurante).toBeNull(); // todavía no lo tiene ningún mesero
        expect(p.TotalPagar).toBe(platos[0].Precio * 2 + platos[1].Precio);
        expect(await detalles(id)).toHaveLength(2);

        const [[vinculo]] = await cx.query("SELECT id_Mesas FROM mesas_pedidos WHERE id_Pedidos = ?", [id]);
        expect(vinculo.id_Mesas).toBe(mesa.id_Mesas);
    });

    test("PE-02 pedido sin ítems -> 400", async () => {
        const r = await request(app).post("/api/pedidos/crear")
            .send({ idMesa: mesa.id_Mesas, totalPagar: 1000, items: [] });

        expect(r.status).toBe(400);
        expect(r.body.message).toBe("Faltan datos obligatorios");
    });

    test("PE-03 el mesero crea un pedido sin decir con qué pagó -> 400", async () => {
        const r = await request(app).post("/api/pedidos/crear").set(auth(tokenMesero))
            .send({ idMesa: mesa.id_Mesas, totalPagar: platos[0].Precio, items: [item(platos[0])] });

        expect(r.status).toBe(400);
        expect(r.body.message).toMatch(/método de pago/);
    });

    test("PE-04 el mesero usa un método de pago que no existe -> 400", async () => {
        const r = await request(app).post("/api/pedidos/crear").set(auth(tokenMesero))
            .send({ idMesa: mesa.id_Mesas, totalPagar: platos[0].Precio, items: [item(platos[0])], idMetodoPago: 99999 });

        expect(r.status).toBe(400);
        expect(r.body.message).toBe("Método de pago no válido.");
    });

    test("PE-05 pedido asistido: el mesero lo crea ya cobrado y la mesa queda ocupada", async () => {
        const r = await request(app).post("/api/pedidos/crear").set(auth(tokenMesero))
            .send({ idMesa: mesa.id_Mesas, totalPagar: platos[0].Precio, items: [item(platos[0])], idMetodoPago: efectivo.id_MetodoPago });

        expect(r.status).toBe(201);
        const p = await pedido(r.body.idPedido);
        expect(p.EstadoPago).toBe("aprobado");
        expect(p.id_Usuarios_Restaurante).toBe(idMesero);
        expect(p.ReferenciaPago).toMatch(/^MES-\d{6}-\d{6}$/);

        const [[m]] = await cx.query("SELECT Estado FROM mesas WHERE id_Mesas = ?", [mesa.id_Mesas]);
        expect(m.Estado).toBe("ocupada");
    });
});

describe("Del mesero a la cocina y a la mesa", () => {
    let id;

    beforeAll(async () => {
        id = await crearPedidoCliente([item(platos[0])]);
    });

    test("PE-06 listar pedidos sin iniciar sesión -> 401", async () => {
        const r = await request(app).get("/api/pedidos/listar");

        expect(r.status).toBe(401);
    });

    test("PE-07 enviar a cocina un pedido que nadie ha tomado -> 409", async () => {
        const r = await request(app).put(`/api/pedidos/estado/${id}`).set(auth(tokenMesero))
            .send({ estado: "preparando" });

        expect(r.status).toBe(409);
        expect(r.body.codigo).toBe("SIN_MESERO");
        expect((await pedido(id)).NombreEstado).toBe("pendiente");
    });

    test("PE-08 el mesero toma el pedido -> 200 y queda a su nombre", async () => {
        const r = await request(app).put(`/api/pedidos/asignar/${id}`).set(auth(tokenMesero));

        expect(r.status).toBe(200);
        expect(r.body.message).toBe("Pedido asignado correctamente");
        expect((await pedido(id)).id_Usuarios_Restaurante).toBe(idMesero);
    });

    test("PE-09 otro mesero intenta tomar el mismo pedido -> 409", async () => {
        const r = await request(app).put(`/api/pedidos/asignar/${id}`).set(auth(tokenMesero2));

        expect(r.status).toBe(409);
        expect(r.body.codigo).toBe("YA_TOMADO");
        expect((await pedido(id)).id_Usuarios_Restaurante).toBe(idMesero);
    });

    test("PE-10 otro mesero intenta cobrar el pedido -> 403", async () => {
        const r = await request(app).put(`/api/pedidos/pago-presencial/${id}`).set(auth(tokenMesero2))
            .send({ metodoPago: "Efectivo" });

        expect(r.status).toBe(403);
        expect(r.body.codigo).toBe("OTRO_MESERO");
    });

    test("PE-11 el mesero envía el pedido a cocina -> 200", async () => {
        const r = await request(app).put(`/api/pedidos/estado/${id}`).set(auth(tokenMesero))
            .send({ estado: "preparando" });

        expect(r.status).toBe(200);
        expect((await pedido(id)).NombreEstado).toBe("preparando");
    });

    test("PE-12 la cocina ve el pedido con sus platos en 'preparando'", async () => {
        const r = await request(app).get("/api/pedidos/estado/preparando").set(auth(tokenCocinero));

        expect(r.status).toBe(200);
        const enCocina = r.body.find(p => p.id_Pedidos === id);
        expect(enCocina).toBeDefined();
        expect(enCocina.detalles[0].NombrePlato).toBe(platos[0].NombrePlato);
    });

    test("PE-13 estado que no existe -> 400", async () => {
        const r = await request(app).put(`/api/pedidos/estado/${id}`).set(auth(tokenCocinero))
            .send({ estado: "volando" });

        expect(r.status).toBe(400);
        expect(r.body.message).toBe("Estado no válido");
    });

    test("PE-14 la cocina marca el pedido como listo -> 200", async () => {
        const r = await request(app).put(`/api/pedidos/estado/${id}`).set(auth(tokenCocinero))
            .send({ estado: "listo" });

        expect(r.status).toBe(200);
        expect((await pedido(id)).NombreEstado).toBe("listo");
    });

    test("PE-15 un pedido listo ya no se puede tomar -> 400", async () => {
        const r = await request(app).put(`/api/pedidos/asignar/${id}`).set(auth(tokenMesero2));

        expect(r.status).toBe(400);
        expect(r.body.message).toMatch(/ya no se puede tomar/);
    });

    test("PE-16 cobro presencial sin método de pago -> 400", async () => {
        const r = await request(app).put(`/api/pedidos/pago-presencial/${id}`).set(auth(tokenMesero)).send({});

        expect(r.status).toBe(400);
        expect(r.body.message).toBe("Selecciona un método de pago.");
    });

    test("PE-17 el mesero cobra en efectivo -> 200 y el pago queda aprobado", async () => {
        const r = await request(app).put(`/api/pedidos/pago-presencial/${id}`).set(auth(tokenMesero))
            .send({ metodoPago: "Efectivo" });

        expect(r.status).toBe(200);
        const p = await pedido(id);
        expect(p.EstadoPago).toBe("aprobado");
        expect(p.id_MetodoPago).toBe(efectivo.id_MetodoPago);
        expect(p.ReferenciaPago).toMatch(/^MNG-/);
        expect(p.FechaPago).not.toBeNull();
    });

    test("PE-18 cobrar dos veces el mismo pedido -> 400", async () => {
        const r = await request(app).put(`/api/pedidos/pago-presencial/${id}`).set(auth(tokenMesero))
            .send({ metodoPago: "Efectivo" });

        expect(r.status).toBe(400);
        expect(r.body.message).toBe("Este pedido ya aparece como pagado.");
    });

    test("PE-19 el mesero entrega el pedido -> 200 y se guarda la hora de entrega", async () => {
        const r = await request(app).put(`/api/pedidos/estado/${id}`).set(auth(tokenMesero))
            .send({ estado: "entregado" });

        expect(r.status).toBe(200);
        const p = await pedido(id);
        expect(p.NombreEstado).toBe("entregado");
        expect(p.FechaEntrega).not.toBeNull();
    });

    test("PE-20 un pedido entregado no se puede cancelar -> 400", async () => {
        const r = await request(app).put(`/api/pedidos/cancelar/${id}`).set(auth(tokenMesero))
            .send({ motivo: "El cliente se arrepintió" });

        expect(r.status).toBe(400);
        expect((await pedido(id)).NombreEstado).toBe("entregado");
    });
});

describe("Agregar, cambiar y quitar platos de un pedido pendiente", () => {
    let id;

    beforeAll(async () => {
        id = await crearPedidoCliente([item(platos[0])]);
    });

    test("PE-21 el cliente agrega otro plato -> 201 y el total se recalcula", async () => {
        const r = await request(app).post(`/api/pedidos/${id}/items`).send(item(platos[1]));

        expect(r.status).toBe(201);
        expect(await detalles(id)).toHaveLength(2);
        expect((await pedido(id)).TotalPagar).toBe(platos[0].Precio + platos[1].Precio);
    });

    test("PE-22 cambia la cantidad de un plato a 3 -> 200 y el total se recalcula", async () => {
        const [, segundo] = await detalles(id);
        const r = await request(app).put(`/api/pedidos/${id}/items/${segundo.id_Detalle_Pedidos}`)
            .send({ cantidadPedido: 3, precioFinal: platos[1].Precio * 3 });

        expect(r.status).toBe(200);
        expect((await pedido(id)).TotalPagar).toBe(platos[0].Precio + platos[1].Precio * 3);
    });

    test("PE-23 cantidad en 0 -> 400", async () => {
        const [primero] = await detalles(id);
        const r = await request(app).put(`/api/pedidos/${id}/items/${primero.id_Detalle_Pedidos}`)
            .send({ cantidadPedido: 0, precioFinal: 0 });

        expect(r.status).toBe(400);
        expect(r.body.message).toBe("Cantidad inválida");
    });

    test("PE-24 quita un plato -> 200 y el total baja", async () => {
        const [primero] = await detalles(id);
        const r = await request(app).delete(`/api/pedidos/${id}/items/${primero.id_Detalle_Pedidos}`);

        expect(r.status).toBe(200);
        expect(await detalles(id)).toHaveLength(1);
        expect((await pedido(id)).TotalPagar).toBe(platos[1].Precio * 3);
    });

    test("PE-25 quitar un plato que no es de este pedido -> 404", async () => {
        const r = await request(app).delete(`/api/pedidos/${id}/items/999999`);

        expect(r.status).toBe(404);
        expect(r.body.message).toBe("Ese ítem no existe en este pedido");
    });

    test("PE-26 cancelar sin motivo -> 400", async () => {
        const r = await request(app).put(`/api/pedidos/cancelar/${id}`).send({});

        expect(r.status).toBe(400);
        expect(r.body.message).toBe("El motivo de cancelación es obligatorio");
    });

    test("PE-27 el cliente cancela su pedido sin pagar -> 200", async () => {
        const r = await request(app).put(`/api/pedidos/cancelar/${id}`).send({ motivo: "Me equivoqué de mesa" });

        expect(r.status).toBe(200);
        expect(r.body.message).toBe("Pedido cancelado correctamente");
        const p = await pedido(id);
        expect(p.NombreEstado).toBe("cancelado");
        expect(p.EstadoReembolso).toBe("no_aplica");
    });
});

describe("Pago en línea, cancelación y reembolso", () => {
    let id;

    beforeAll(async () => {
        id = await crearPedidoCliente([item(platos[0])]);
    });

    test("PE-28 pago con Nequi y celular mal escrito -> 400 y queda rechazado", async () => {
        const r = await request(app).put(`/api/pedidos/simular-pago/${id}`)
            .send({ idMetodoPago: nequi.id_MetodoPago, datos: { celular: "12345", codigo: "123456" } });

        expect(r.status).toBe(400);
        expect(r.body.estadoPago).toBe("rechazado");
        expect((await pedido(id)).EstadoPago).toBe("rechazado");
    });

    test("PE-29 pago con Nequi y datos correctos -> 200 y queda aprobado", async () => {
        const r = await request(app).put(`/api/pedidos/simular-pago/${id}`)
            .send({ idMetodoPago: nequi.id_MetodoPago, datos: { celular: "3001234567", codigo: "123456" } });

        expect(r.status).toBe(200);
        expect(r.body.estadoPago).toBe("aprobado");
        const p = await pedido(id);
        expect(p.EstadoPago).toBe("aprobado");
        expect(p.ReferenciaPago).toBe(r.body.referencia);
    });

    test("PE-30 el cliente no puede cancelar un pedido ya pagado -> 400", async () => {
        const r = await request(app).put(`/api/pedidos/cancelar/${id}`).send({ motivo: "Ya no lo quiero" });

        expect(r.status).toBe(400);
        expect(r.body.message).toMatch(/ya fue pagado/);
        expect((await pedido(id)).NombreEstado).toBe("pendiente");
    });

    test("PE-31 no se puede cambiar un pedido ya pagado -> 400", async () => {
        const r = await request(app).post(`/api/pedidos/${id}/items`).send(item(platos[1]));

        expect(r.status).toBe(400);
        expect(r.body.message).toMatch(/ya está pagado/);
        expect(await detalles(id)).toHaveLength(1);
    });

    test("PE-32 el mesero toma y cancela el pedido pagado -> queda pendiente de reembolso", async () => {
        await request(app).put(`/api/pedidos/asignar/${id}`).set(auth(tokenMesero)).expect(200);
        const r = await request(app).put(`/api/pedidos/cancelar/${id}`).set(auth(tokenMesero))
            .send({ motivo: "Se acabó el plato" });

        expect(r.status).toBe(200);
        expect(r.body.message).toMatch(/pendiente de reembolso/);
        const p = await pedido(id);
        expect(p.NombreEstado).toBe("cancelado");
        expect(p.EstadoPago).toBe("aprobado"); // el pago sí ocurrió
        expect(p.EstadoReembolso).toBe("pendiente");
        expect(p.MotivoCancelacion).toBe("Se acabó el plato");
    });

    test("PE-33 el administrador marca el reembolso como hecho -> 200", async () => {
        const r = await request(app).put(`/api/pedidos/reembolso/${id}`).set(auth(tokenAdmin));

        expect(r.status).toBe(200);
        expect((await pedido(id)).EstadoReembolso).toBe("reembolsado");
    });

    test("PE-34 marcar otra vez el mismo reembolso -> 400", async () => {
        const r = await request(app).put(`/api/pedidos/reembolso/${id}`).set(auth(tokenAdmin));

        expect(r.status).toBe(400);
        expect(r.body.message).toBe("Este pedido no tiene un reembolso pendiente.");
    });
});