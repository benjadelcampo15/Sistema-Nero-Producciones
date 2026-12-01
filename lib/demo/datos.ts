// Datos de la demo de Planix: una productora ficticia completa.
//
// cargarDemo() borra todo lo que haya en la base y la deja como nueva:
// depósitos, cuentas, productos con stock y costo, proveedores con promos,
// pedidos, eventos con ingresos y egresos, cheques, clientes, personal, salidas
// por conteo y el usuario demo. Las fechas se arman alrededor de hoy, así la
// demo siempre se ve "al día". La usan el script (npm run demo:datos) y el cron
// nocturno de la instalación demo. Sin alias "@/": también la corre Node directo.

import type { SupabaseClient } from "@supabase/supabase-js";

export const EMAIL_DEMO = "demo@demo.com";
export const CLAVE_DEMO = "demo1234";

/** Base de Nero: la demo nunca se carga ahí. */
const REF_NERO = "kxlbygaidukxepszkoeo";

export async function cargarDemo(sb: SupabaseClient, url: string, clave = CLAVE_DEMO) {
  if (url.includes(REF_NERO)) throw new Error("La demo no se carga en la base de Nero");

  // ─── Utilidades ──────────────────────────────────────────────────────────────
  type Fila = Record<string, unknown>;
  async function insertar<T = { id: string }>(tabla: string, filas: Fila | Fila[], campos = "id"): Promise<T[]> {
    // defaultToNull: false → lo que no viene en una fila toma el valor por defecto de la columna.
    const { data, error } = await sb.from(tabla).insert(filas, { defaultToNull: false }).select(campos);
    if (error) throw new Error(`${tabla}: ${error.message}`);
    return data as T[];
  }
  async function vaciar(tabla: string, columna = "id") {
    const { error } = await sb.from(tabla).delete().not(columna, "is", null);
    if (error && !/does not exist|schema cache/.test(error.message)) throw new Error(`vaciar ${tabla}: ${error.message}`);
  }
  // Números "al azar" pero siempre iguales (la demo se ve igual cada noche).
  let semilla = 20261029; // arranca igual en cada carga
  const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
  const entre = (a: number, b: number) => Math.round(a + azar() * (b - a));
  const redondo = (n: number, a = 1000) => Math.round(n / a) * a;

  const hoy = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires" }).format(new Date()) + "T12:00:00Z");
  /** Fecha a `dias` de hoy (negativo: pasado), como "YYYY-MM-DD". */
  const dia = (dias: number) => new Date(hoy.getTime() + dias * 86_400_000).toISOString().slice(0, 10);

  // ─── 1. Vaciar la base de la demo ────────────────────────────────────────────
  // Consumido (FUDO): antes que productos y eventos (las recetas y los conteos los referencian).
  await vaciar("consumo_fisico");
  await vaciar("fudo_importaciones");
  await vaciar("fudo_productos");
  await sb.from("fudo_config").update({ tolerancia_unid: 0, tolerancia_pct: 0 }).not("empresa", "is", null);
  {
    const { data: archivos } = await sb.storage.from("fudo").list("reportes", { limit: 1000 });
    if (archivos?.length) await sb.storage.from("fudo").remove(archivos.map((a) => `reportes/${a.name}`));
  }
  for (const t of [
    "movimientos_stock", "salidas_stock", "entradas_stock", "pedido_items", "pedidos", "proveedor_productos", "productos",
    "extracto_lineas", "extractos", "cheques", "saldos_bancarios", "pago_aplicaciones", "comprobantes_emitidos", "transacciones", "pagos_cuenta", "facturas",
    "convocados", "puestos_evento", "cajas_evento", "polizas", "planillas_evento", "presupuestos", "eventos", "clientes", "proveedores",
    "personal_envios", "personal", "asiento_lineas", "asientos",
  ]) await vaciar(t);
  await vaciar("cuentas_bancarias");
  await vaciar("depositos");
  // Tareas (se borra todo en cascada desde los espacios), Propuestas y Solicitudes de pagos.
  await vaciar("tareas_importaciones");
  await vaciar("tareas_busquedas");
  await vaciar("tareas_espacios");
  await vaciar("propuestas_pago");
  await vaciar("cartas");
  {
    const { data: archivos } = await sb.storage.from("cartas").list("subidos", { limit: 1000 });
    if (archivos?.length) await sb.storage.from("cartas").remove(archivos.map((a) => `subidos/${a.name}`));
  }
  await vaciar("solicitudes_pago");
  await vaciar("auditoria");

  // ─── 2. Usuario demo ─────────────────────────────────────────────────────────
  const { data: usuarios } = await sb.auth.admin.listUsers();
  // En la demo solo existe el usuario demo: los demás (y los de antes) se borran.
  for (const u of usuarios?.users ?? []) if (u.email !== EMAIL_DEMO) await sb.auth.admin.deleteUser(u.id);
  let idDemo = usuarios?.users.find((u) => u.email === EMAIL_DEMO)?.id;
  if (!idDemo) {
    const { data, error } = await sb.auth.admin.createUser({ email: EMAIL_DEMO, password: clave, email_confirm: true });
    if (error || !data.user) throw new Error(`usuario demo: ${error?.message}`);
    idDemo = data.user.id;
  } else {
    // Cada noche vuelve la clave de siempre (por si alguien la cambió).
    await sb.auth.admin.updateUserById(idDemo, { password: clave });
  }
  await sb.from("permisos").delete().eq("usuario_id", idDemo);
  await sb.from("perfiles").upsert({ id: idDemo, nombre: "Usuario Demo", email: EMAIL_DEMO, es_admin: false, activo: true, debe_cambiar_contrasena: false });
  await insertar(
    "permisos",
    ["financiero", "objetivos", "facturas", "facturar", "cheques", "stock", "eventos", "presupuestos", "livings", "operativa", "pagos", "tareas", "quilmes", "quilmes_costos", "cartas"].map((seccion) => ({ usuario_id: idDemo, seccion, nivel: "editar" })),
    "usuario_id",
  );

  // ─── 2b. Tareas: espacio RUTA con un tablero de ejemplo ──────────────────────
  {
    const [espacio] = await insertar("tareas_espacios", { nombre: "RUTA", descripcion: "Tableros del equipo de Ruta" });
    await insertar("tareas_espacio_miembros", { espacio_id: espacio.id, usuario_id: idDemo, rol: "admin" }, "espacio_id");
    const [tablero] = await insertar("tareas_tableros", { espacio_id: espacio.id, nombre: "Marketing", fondo: "c:oceano", descripcion: "Campañas y contenidos de Ruta" });
    await insertar("tareas_tablero_miembros", { tablero_id: tablero.id, usuario_id: idDemo, rol: "admin" }, "tablero_id");
    const listas = await insertar("tareas_listas", ["Por hacer", "En proceso", "En revisión", "Terminado"].map((nombre, i) => ({ tablero_id: tablero.id, nombre, posicion: (i + 1) * 1024 })));
    const { data: etiquetas } = await sb.from("tareas_etiquetas").select("id, color").eq("tablero_id", tablero.id);
    const etiqueta = async (color: string, nombre: string) => {
      const e = etiquetas?.find((x) => x.color === color);
      if (e) await sb.from("tareas_etiquetas").update({ nombre }).eq("id", e.id);
      return e?.id;
    };
    const urgente = await etiqueta("rojo", "Urgente");
    const cliente = await etiqueta("azul", "Cliente");
    const diseno = await etiqueta("violeta", "Diseño");
    const vence = (dias: number) => `${dia(dias)}T18:00:00-03:00`;
    const tarjetas: { titulo: string; lista: number; dias?: number; etiquetas?: (string | undefined)[]; mia?: boolean; checklist?: [string, boolean][]; hecha?: boolean }[] = [
      { titulo: "Preparar propuesta comercial", lista: 0, dias: 3, etiquetas: [cliente], mia: true },
      { titulo: "Revisar campaña de Instagram", lista: 0, dias: -1, etiquetas: [urgente] },
      { titulo: "Enviar presupuesto a Bodega Los Álamos", lista: 1, dias: 1, etiquetas: [cliente, urgente], mia: true },
      { titulo: "Lanzamiento campaña de verano", lista: 1, dias: 7, etiquetas: [diseno], mia: true, checklist: [["Preparar textos", true], ["Diseñar piezas", true], ["Revisar contenido", true], ["Aprobar publicación", false], ["Programar campaña", false]] },
      { titulo: "Diseñar contenido para redes", lista: 2, dias: 2, etiquetas: [diseno] },
      { titulo: "Confirmar reunión con el cliente", lista: 3, dias: -2, hecha: true },
    ];
    for (const [i, t] of tarjetas.entries()) {
      const [c] = await insertar("tareas_tarjetas", { lista_id: listas[t.lista].id, tablero_id: tablero.id, titulo: t.titulo, posicion: (i + 1) * 1024, vence: t.dias === undefined ? null : vence(t.dias), completada: !!t.hecha });
      if (t.mia) await insertar("tareas_tarjeta_miembros", { tarjeta_id: c.id, usuario_id: idDemo }, "tarjeta_id");
      for (const e of t.etiquetas ?? []) if (e) await insertar("tareas_tarjeta_etiquetas", { tarjeta_id: c.id, etiqueta_id: e }, "tarjeta_id");
      if (t.checklist) {
        const [ch] = await insertar("tareas_checklists", { tarjeta_id: c.id, nombre: "Lanzamiento", posicion: 1024 });
        await insertar("tareas_checklist_items", t.checklist.map(([texto, hecho], k) => ({ checklist_id: ch.id, texto, hecho, posicion: (k + 1) * 1024 })));
      }
    }
    await insertar("tareas_reglas", {
      tablero_id: tablero.id,
      nombre: "Al terminar, completar",
      disparador: { tipo: "movida_a", dato: listas[3].id },
      acciones: [{ tipo: "completar" }],
    });
    // Los avisos que generó la carga no son novedades reales.
    await vaciar("notificaciones");
  }

  // ─── 3. Bancos, depósitos y categorías ───────────────────────────────────────
  const [galicia, mp, caja] = await insertar("cuentas_bancarias", [
    { nombre: "Galicia", banco: "Banco Galicia", tipo: "cuenta_corriente", descubierto: 5_000_000, empresa: "nero" },
    { nombre: "Mercado Pago", banco: "Mercado Pago", tipo: "billetera", empresa: "nero" },
    { nombre: "Caja", banco: "Efectivo", tipo: "efectivo", empresa: "nero" },
  ]);
  await insertar("saldos_bancarios", [
    { cuenta_id: galicia.id, fecha: dia(-60), saldo: 8_400_000 },
    { cuenta_id: mp.id, fecha: dia(-60), saldo: 1_250_000 },
    { cuenta_id: caja.id, fecha: dia(-60), saldo: 380_000 },
    { cuenta_id: galicia.id, fecha: dia(0), saldo: 12_950_000 },
    { cuenta_id: mp.id, fecha: dia(0), saldo: 2_310_000 },
    { cuenta_id: caja.id, fecha: dia(0), saldo: 520_000 },
  ]);
  const [deposito, barra] = await insertar("depositos", [{ nombre: "Depósito central" }, { nombre: "Barra principal" }]);

  const { data: categorias } = await sb.from("categorias").select("id, nombre, tipo");
  const categoria = (tipo: "ingreso" | "egreso", nombre: string) => {
    const c = categorias?.find((x) => x.tipo === tipo && x.nombre === nombre) ?? categorias?.find((x) => x.tipo === tipo);
    if (!c) throw new Error(`falta la categoría ${tipo} ${nombre}`);
    return c.id;
  };

  // ─── 4. Clientes, proveedores y personal ─────────────────────────────────────
  const clientes = await insertar<{ id: string; razon_social: string }>(
    "clientes",
    [
      { razon_social: "Bodega Los Álamos S.A.", doc_tipo: 80, doc_nro: "30712345671", condicion_iva: 1, email: "eventos@losalamos.demo" },
      { razon_social: "Cervecería Andina S.R.L.", doc_tipo: 80, doc_nro: "30709876541", condicion_iva: 1, email: "marketing@andina.demo" },
      { razon_social: "Banco del Oeste S.A.", doc_tipo: 80, doc_nro: "30501234561", condicion_iva: 1 },
      { razon_social: "Martina Ruiz", doc_tipo: 96, doc_nro: "35123456", condicion_iva: 5 },
      { razon_social: "Club Social Mendoza", doc_tipo: 80, doc_nro: "30698765431", condicion_iva: 4 },
    ],
    "id, razon_social",
  );
  const [andina, delValle] = await insertar("proveedores", [
    { razon_social: "Distribuidora Andina", contacto: "Pablo", telefono: "2610000001", email: "pedidos@distandina.demo", cuit: "30711111119", empresa: "nero" },
    { razon_social: "Bebidas del Valle", contacto: "Carla", telefono: "2610000002", email: "ventas@delvalle.demo", cuit: "30722222225" },
  ]);
  const personal = await insertar(
    "personal",
    [
      ["Lucía", "Gómez", "38123456"], ["Tomás", "Pereyra", "40234567"], ["Camila", "Sosa", "39345678"], ["Joaquín", "Díaz", "41456789"],
      ["Valentina", "Romero", "37567890"], ["Facundo", "Torres", "42678901"], ["Sofía", "Álvarez", "36789012"], ["Mateo", "Ruiz", "43890123"],
    ].map(([nombre, apellido, dni]) => ({ nombre, apellido, dni, telefono: `261${dni.slice(-7)}`, alias_cbu: `${nombre}.${apellido}.mp`.toLowerCase() })),
  );

  // ─── 5. Productos con stock inicial y costo ─────────────────────────────────
  const catalogo: { nombre: string; unidad: string; costo: number; stock: number; minimo: number; prov: string; promo?: string }[] = [
    { nombre: "Fernet Branca 750", unidad: "botella", costo: 15_900, stock: 60, minimo: 40, prov: andina.id, promo: "10+1" },
    { nombre: "Gin Bombay 750", unidad: "botella", costo: 28_500, stock: 24, minimo: 18, prov: andina.id, promo: "4+1" },
    { nombre: "Vodka Absolut 750", unidad: "botella", costo: 24_800, stock: 30, minimo: 20, prov: andina.id, promo: "4+1" },
    { nombre: "Aperol 750", unidad: "botella", costo: 11_200, stock: 36, minimo: 24, prov: andina.id },
    { nombre: "Whisky Johnnie Red 750", unidad: "botella", costo: 31_000, stock: 12, minimo: 10, prov: andina.id, promo: "4+1" },
    { nombre: "Espumante Extra Brut", unidad: "botella", costo: 9_800, stock: 48, minimo: 36, prov: andina.id },
    { nombre: "Vino Malbec de la casa", unidad: "botella", costo: 5_200, stock: 120, minimo: 60, prov: andina.id },
    { nombre: "Coca-Cola lata 354", unidad: "unidad", costo: 1_450, stock: 480, minimo: 300, prov: delValle.id, promo: "10%" },
    { nombre: "Coca-Cola Zero lata 354", unidad: "unidad", costo: 1_450, stock: 240, minimo: 200, prov: delValle.id, promo: "10%" },
    { nombre: "Sprite lata 354", unidad: "unidad", costo: 1_400, stock: 180, minimo: 120, prov: delValle.id },
    { nombre: "Tónica lata 354", unidad: "unidad", costo: 1_350, stock: 300, minimo: 200, prov: delValle.id },
    { nombre: "Agua sin gas 500", unidad: "unidad", costo: 480, stock: 600, minimo: 400, prov: delValle.id },
    { nombre: "Red Bull 250", unidad: "unidad", costo: 2_200, stock: 288, minimo: 200, prov: delValle.id },
    { nombre: "Cerveza lata 473", unidad: "unidad", costo: 1_650, stock: 720, minimo: 480, prov: delValle.id },
    { nombre: "Hielo bolsa 2 kg", unidad: "unidad", costo: 1_200, stock: 80, minimo: 60, prov: delValle.id },
    { nombre: "Vasos descartables 500", unidad: "pack", costo: 3_500, stock: 25, minimo: 20, prov: delValle.id },
  ];
  const productos = await insertar<{ id: string; nombre: string }>(
    "productos",
    catalogo.map((p) => ({ nombre: p.nombre, unidad: p.unidad, stock_minimo: p.minimo })),
    "id, nombre",
  );
  const idProducto = (nombre: string) => productos.find((p) => p.nombre === nombre)!.id;
  // Carga inicial hace dos meses: 70 % en el depósito y 30 % en la barra.
  await insertar(
    "movimientos_stock",
    catalogo.flatMap((p) => [
      { producto_id: idProducto(p.nombre), deposito_id: deposito.id, tipo: "ajuste", cantidad: Math.round(p.stock * 0.7), costo_unitario: p.costo, fecha: dia(-62), motivo: "Carga inicial de stock" },
      { producto_id: idProducto(p.nombre), deposito_id: barra.id, tipo: "ajuste", cantidad: Math.round(p.stock * 0.3), costo_unitario: p.costo, fecha: dia(-62), motivo: "Carga inicial de stock" },
    ]),
  );
  await insertar(
    "proveedor_productos",
    catalogo.map((p) => ({ proveedor_id: p.prov, producto_id: idProducto(p.nombre), precio: p.costo, promo: p.promo ?? null })),
    "producto_id",
  );

  // ─── 6. Pedidos: dos recibidos y uno enviado ────────────────────────────────
  const bonificadas = (promo: string | undefined, cantidad: number) => {
    const m = /^(\d+)\+(\d+)$/.exec(promo ?? "");
    return m ? Math.floor(cantidad / Number(m[1])) * Number(m[2]) : 0;
  };
  async function pedido(proveedor: string, fecha: string, estado: "recibido" | "enviado", items: [string, number][]) {
    const [p] = await insertar<{ id: string; numero: number }>(
      "pedidos",
      { proveedor_id: proveedor, deposito_id: deposito.id, fecha, fecha_entrega: dia(Number(fecha.slice(8)) % 3), estado, recibido_en: estado === "recibido" ? fecha : null },
      "id, numero",
    );
    await insertar(
      "pedido_items",
      items.map(([nombre, cantidad], orden) => {
        const c = catalogo.find((x) => x.nombre === nombre)!;
        return {
          pedido_id: p.id, orden, producto_id: idProducto(nombre), cantidad, precio_unitario: c.promo?.endsWith("%") ? redondo(c.costo * 0.9, 10) : c.costo,
          promo: c.promo ?? null, bonificadas: bonificadas(c.promo, cantidad),
          cantidad_recibida: estado === "recibido" ? cantidad : null, bonificadas_recibidas: estado === "recibido" ? bonificadas(c.promo, cantidad) : null,
        };
      }),
    );
    if (estado === "recibido") {
      await insertar(
        "movimientos_stock",
        items.flatMap(([nombre, cantidad]) => {
          const c = catalogo.find((x) => x.nombre === nombre)!;
          const regalo = bonificadas(c.promo, cantidad);
          return [
            { producto_id: idProducto(nombre), deposito_id: deposito.id, tipo: "entrada", cantidad, costo_unitario: c.costo, fecha, motivo: `Pedido N° ${p.numero}`, pedido_id: p.id },
            ...(regalo ? [{ producto_id: idProducto(nombre), deposito_id: deposito.id, tipo: "entrada", cantidad: regalo, costo_unitario: 0, fecha, motivo: `Pedido N° ${p.numero} · bonificación`, pedido_id: p.id }] : []),
          ];
        }),
      );
    }
  }
  await pedido(andina.id, dia(-40), "recibido", [["Fernet Branca 750", 40], ["Gin Bombay 750", 12], ["Vodka Absolut 750", 12]]);
  await pedido(delValle.id, dia(-25), "recibido", [["Coca-Cola lata 354", 240], ["Tónica lata 354", 120], ["Cerveza lata 473", 480], ["Agua sin gas 500", 300]]);
  await pedido(andina.id, dia(-2), "enviado", [["Fernet Branca 750", 30], ["Aperol 750", 24], ["Whisky Johnnie Red 750", 8]]);

  // ─── 7. Eventos con sus ingresos, egresos y salidas de barra ────────────────
  const eventos = [
    { nombre: "Casamiento Ruiz – Gómez", dias: -48, lugar: "Finca Los Álamos", estado: "cerrado", empresa: "nero", cobro: 18_500_000, cliente: "Martina Ruiz" },
    { nombre: "Lanzamiento Cerveza Andina", dias: -33, lugar: "Galpón Godoy Cruz", estado: "cerrado", empresa: "ruta", cobro: 12_800_000, cliente: "Cervecería Andina S.R.L." },
    { nombre: "Fiesta Bodega Los Álamos", dias: -19, lugar: "Bodega Los Álamos", estado: "cerrado", empresa: "nero", cobro: 24_000_000, cliente: "Bodega Los Álamos S.A." },
    { nombre: "Corporativo Banco del Oeste", dias: -6, lugar: "Hotel Plaza", estado: "cerrado", empresa: "ruta", cobro: 9_600_000, cliente: "Banco del Oeste S.A." },
    { nombre: "Sunset en la terraza", dias: 0, lugar: "Terraza Arístides", estado: "planificado", empresa: "nero", cobro: 7_500_000, cliente: "Club Social Mendoza" },
    { nombre: "Festival de Primavera", dias: 9, lugar: "Parque Central", estado: "planificado", empresa: "nero", cobro: 30_000_000, cliente: "Club Social Mendoza" },
    { nombre: "Cena de fin de año Club Social", dias: 38, lugar: "Club Social Mendoza", estado: "planificado", empresa: "nero", cobro: 14_500_000, cliente: "Club Social Mendoza" },
  ];
  const movimientos: Fila[] = [];
  const chequesFilas: Fila[] = [];
  for (const e of eventos) {
    const [ev] = await insertar("eventos", { nombre: e.nombre, fecha: dia(e.dias), lugar: e.lugar, estado: e.estado, empresa: e.empresa, presupuesto: redondo(e.cobro * 0.6, 100_000) });
    const pasado = e.dias < 0;
    const neto = e.cobro;
    // El evento de hoy: cierre de cajas a medio hacer (una cerrada con faltante, otra abierta).
    if (e.dias === 0) {
      await insertar("cajas_evento", [
        { evento_id: ev.id, nombre: "Barra 1", responsable: "Lucía Gómez", monto_inicial: 50_000, monto_fudo: 1_284_500, efectivo_final: 1_330_500, fudo_posnet: 2_215_000, posnet_cierre: 2_215_000, orden: 1, cerrada_en: new Date().toISOString(),
          billetes: { "20000": 41, "10000": 39, "2000": 50, "1000": 20, "500": 1 } },
        { evento_id: ev.id, nombre: "Barra 2", responsable: "Tomás Pereyra", monto_inicial: 50_000, monto_fudo: 968_000, fudo_posnet: 1_640_500, orden: 2 },
        { evento_id: ev.id, nombre: "Entrada", responsable: "Camila Sosa", monto_inicial: 30_000, orden: 3 },
      ]);
    }
    // El próximo evento ya tiene su personal repartido por puestos.
    if (e.dias === 9) {
      const puestos = await insertar("puestos_evento", [
        { evento_id: ev.id, nombre: "Barra", color: "#dc2626", orden: 1 },
        { evento_id: ev.id, nombre: "Seguridad", color: "#2563eb", orden: 2 },
        { evento_id: ev.id, nombre: "Caja", color: "#16a34a", orden: 3 },
        { evento_id: ev.id, nombre: "Producción", color: "#7c3aed", orden: 4 },
      ]);
      const reparto = [0, 0, 0, 1, 1, 2, 3];
      await insertar(
        "convocados",
        personal.map((p, i) => ({ evento_id: ev.id, persona_id: p.id, origen: "manual", puesto_id: i < reparto.length ? puestos[reparto[i]].id : null, seguro: i < 5 ? "cubierto" : "solicitado" })),
      );
    }
    // Ingreso del evento (facturado con IVA); el futuro, pendiente.
    movimientos.push({
      empresa: e.empresa, tipo: "ingreso", monto: neto, fecha: dia(e.dias + (pasado ? 5 : 0)), descripcion: e.nombre, contraparte: e.cliente,
      categoria_id: categoria("ingreso", "Eventos"), evento_id: ev.id, medio_pago: "transferencia", estado: pasado ? "real" : "pendiente", facturado: true, iva: redondo(neto * 0.21, 1),
    });
    // Costos del evento.
    const costos: [string, string, number][] = [
      ["Técnica", "Sonido e iluminación", 0.14], ["Artística", "DJ y show en vivo", 0.12], ["Logística", "Fletes y armado", 0.06],
      ["Staff", "Mozos y barra", 0.08], ["Seguridad", "Seguridad del evento", 0.03], ["Producción", "Ambientación", 0.07],
    ];
    for (const [cat, desc, pct] of costos) {
      const monto = redondo(neto * pct * (0.85 + azar() * 0.3));
      const conCheque = cat === "Técnica" && e.dias > -40;
      movimientos.push({
        empresa: e.empresa, tipo: "egreso", monto, fecha: dia(e.dias - entre(0, 4)), descripcion: `${desc} · ${e.nombre}`, contraparte: `Proveedor ${cat}`,
        categoria_id: categoria("egreso", cat), evento_id: ev.id, medio_pago: conCheque ? "cheque_emitido" : "transferencia",
        estado: pasado ? "real" : "pendiente", facturado: cat !== "Staff", iva: cat !== "Staff" ? redondo(monto * 0.21, 1) : null,
      });
      if (conCheque) chequesFilas.push({ tipo: "emitido", estado: pasado && e.dias < -10 ? "debitado" : "pendiente", electronico: true, numero: String(entre(10_000_000, 99_999_999)), banco: "Banco Galicia", monto, fecha_emision: dia(e.dias - 3), fecha_pago: dia(e.dias + 27), contraparte: `Proveedor ${cat}`, evento_id: ev.id, empresa: e.empresa });
    }
    // Salida de barra del evento (conteo al final de la noche), con su costo.
    if (pasado) {
      const [salida] = await insertar("salidas_stock", { fecha: dia(e.dias), deposito_id: barra.id, evento_id: ev.id, modo: "conteo", motivo: "Conteo de barra" });
      const lineas = catalogo.filter(() => azar() > 0.3).map((p) => {
        const inicial = Math.round(p.stock * 0.3);
        const sale = Math.max(1, Math.round(inicial * (0.08 + azar() * 0.12)));
        return { producto_id: idProducto(p.nombre), deposito_id: barra.id, tipo: "salida", cantidad: -sale, costo_unitario: p.costo, fecha: dia(e.dias), motivo: "Conteo de barra", evento_id: ev.id, salida_id: salida.id, stock_inicial: inicial, stock_contado: inicial - sale };
      });
      await insertar("movimientos_stock", lineas);
    }
  }
  // Gastos fijos de los últimos tres meses (y el próximo, pendiente).
  for (let m = -2; m <= 1; m++) {
    const d = (n: number) => dia(m * 30 + n - 10);
    const estado = m <= 0 ? "real" : "pendiente";
    movimientos.push(
      { empresa: "nero", tipo: "egreso", monto: 4_800_000, fecha: d(5), descripcion: "Sueldos del equipo", contraparte: "Equipo", categoria_id: categoria("egreso", "Sueldos"), medio_pago: "transferencia", estado },
      { empresa: "nero", tipo: "egreso", monto: entre(900_000, 1_400_000), fecha: d(15), descripcion: "IVA y Ingresos Brutos", contraparte: "ARCA / Rentas", categoria_id: categoria("egreso", "Impuestos"), medio_pago: "transferencia", estado },
      { empresa: "nero", tipo: "egreso", monto: entre(350_000, 600_000), fecha: d(10), descripcion: "Publicidad en redes", contraparte: "Meta Ads", categoria_id: categoria("egreso", "Marketing"), medio_pago: "tarjeta", estado },
      { empresa: "ruta", tipo: "ingreso", monto: 2_400_000, fecha: d(8), descripcion: "Fee mensual · Cervecería Andina", contraparte: "Cervecería Andina S.R.L.", categoria_id: categoria("ingreso", "Fee"), medio_pago: "transferencia", estado, facturado: true, iva: 504_000 },
      { empresa: "ruta", tipo: "egreso", monto: 1_900_000, fecha: d(6), descripcion: "Sueldos del equipo de la agencia", contraparte: "Equipo", categoria_id: categoria("egreso", "Sueldos"), medio_pago: "transferencia", estado },
    );
  }
  // Venta de la barra (cobros con Mercado Pago y efectivo).
  for (const e of eventos.filter((x) => x.dias < 0 && x.empresa === "nero")) {
    movimientos.push({ empresa: "nero", tipo: "ingreso", monto: redondo(e.cobro * 0.35), fecha: dia(e.dias + 1), descripcion: `Ventas de barra · ${e.nombre}`, contraparte: "Mercado Pago", categoria_id: categoria("ingreso", "Revoleo de mercadería"), medio_pago: "mercado_pago", estado: "real" });
  }
  // Un cheque recibido de un cliente.
  chequesFilas.push({ tipo: "recibido", estado: "pendiente", electronico: true, numero: "45879123", banco: "Banco Nación", monto: 6_000_000, fecha_emision: dia(-4), fecha_pago: dia(12), contraparte: "Club Social Mendoza", empresa: "nero" });
  await insertar("transacciones", movimientos);
  await insertar("cheques", chequesFilas);

  // Un proyecto Quilmes: presupuesto comercial (Solicitudes) y algunos gastos reales internos.
  {
    const [q] = await insertar("eventos", { tipo: "quilmes", nombre: "Quilmes – Activación de verano", fecha: dia(20), lugar: "Paseo Costanera", estado: "planificado", empresa: "nero" });
    const solicitudes = [
      ["Técnica (sonido e iluminación)", 1_500_000, "A21"],
      ["Escenario y ambientación", 900_000, "A21"],
      ["Personal de activación", 400_000, "A21"],
      ["Logística", 250_000, "sin"],
    ].map(([detalle, neto, tipo_iva], orden) => ({
      id: crypto.randomUUID(),
      evento_id: q.id,
      orden,
      detalle,
      neto,
      tipo_iva,
      iva: tipo_iva === "A21" ? Math.round((neto as number) * 21) / 100 : 0,
    }));
    await insertar("quilmes_solicitudes", solicitudes);
    const gasto = (solicitud: number | null, detalle: string, neto: number, factura: string) => ({
      id: crypto.randomUUID(),
      sector: "",
      detalle,
      neto,
      tipo_factura: factura,
      iva: factura === "A21" ? Math.round(neto * 21) / 100 : 0,
      urgente: false,
      sena: 0,
      datos_bancarios: "",
      solicitud_id: solicitud === null ? null : solicitudes[solicitud].id,
    });
    await insertar(
      "planillas_evento",
      {
        evento_id: q.id,
        datos: {
          alicuota_iibb: 4,
          ingresos: [],
          entradas: [],
          gastos: [gasto(0, "Sonido", 700_000, "A21"), gasto(0, "Iluminación", 400_000, "A21"), gasto(1, "Escenario modular", 600_000, "A21"), gasto(null, "Flete adicional", 80_000, "")],
        },
      },
      "evento_id",
    );
  }

  // ─── Cuentas corrientes: facturas de proveedores y a clientes sin pagar ────
  const cuitAndina = "30711111119";
  const facturasProveedor = [
    { numero: "00004512", dias: -40, total: 2_350_000 },
    { numero: "00004598", dias: -18, total: 1_480_000 },
    { numero: "00004650", dias: -5, total: 960_000 },
  ];
  for (const fp of facturasProveedor) {
    const [fa] = await insertar("facturas", {
      archivo_path: `demo/andina-${fp.numero}.pdf`, archivo_nombre: `Factura ${fp.numero}.pdf`, archivo_tipo: "application/pdf", estado: "aprobada",
      tipo_comprobante: "Factura A", punto_venta: "0003", numero: fp.numero, fecha_emision: dia(fp.dias), cuit_emisor: cuitAndina,
      razon_social_emisor: "Distribuidora Andina", total: fp.total, iva: redondo((fp.total * 0.21) / 1.21, 1), neto: redondo(fp.total / 1.21, 1), empresa: "nero",
    });
    await insertar("transacciones", {
      empresa: "nero", tipo: "egreso", monto: fp.total, fecha: dia(fp.dias), descripcion: "Bebidas para la barra", contraparte: "Distribuidora Andina",
      categoria_id: categoria("egreso", "Proveedores"), medio_pago: "transferencia", estado: "pendiente", facturado: true, iva: redondo((fp.total * 0.21) / 1.21, 1), factura_id: fa.id,
    });
  }
  const club = clientes.find((x) => x.razon_social === "Club Social Mendoza")!;
  const bodega = clientes.find((x) => x.razon_social === "Bodega Los Álamos S.A.")!;
  const facturasCliente = [
    { cliente: club, nro: 231, dias: -25, total: 8_500_000, doc: "30698765431", cond: 4 },
    { cliente: club, nro: 236, dias: -3, total: 4_200_000, doc: "30698765431", cond: 4 },
    { cliente: bodega, nro: 228, dias: -30, total: 6_050_000, doc: "30712345671", cond: 1 },
  ];
  for (const fc of facturasCliente) {
    const [trx] = await insertar("transacciones", {
      empresa: "nero", tipo: "ingreso", monto: fc.total, fecha: dia(fc.dias), descripcion: "Producción integral del evento", contraparte: fc.cliente.razon_social,
      categoria_id: categoria("ingreso", "Eventos"), medio_pago: "transferencia", estado: "pendiente", facturado: true, iva: redondo((fc.total * 0.21) / 1.21, 1),
    });
    await insertar("comprobantes_emitidos", {
      entorno: "produccion", estado: "emitido", tipo_cbte: fc.cond === 1 ? 1 : 6, punto_venta: 2, numero: fc.nro, fecha: dia(fc.dias), concepto: 2,
      fecha_servicio_desde: dia(fc.dias), fecha_servicio_hasta: dia(fc.dias), fecha_vto_pago: dia(fc.dias + 15), doc_tipo: 80, doc_nro: fc.doc,
      receptor_nombre: fc.cliente.razon_social, condicion_iva_receptor: fc.cond, items: [{ descripcion: "Producción integral del evento", cantidad: 1, precio: fc.total }],
      neto: redondo(fc.total / 1.21, 1), iva: redondo((fc.total * 0.21) / 1.21, 1), total: fc.total, cae: `7643${fc.nro}112233`, cae_vto: dia(fc.dias + 10),
      empresa: "nero", cliente_id: fc.cliente.id, transaccion_id: trx.id, token: `demo-${fc.nro}-${Math.round(azar() * 1e9)}`,
    });
  }


  return `${clientes.length} clientes · ${productos.length} productos · ${eventos.length} eventos · ${movimientos.length} movimientos · ${chequesFilas.length} cheques`;
}
