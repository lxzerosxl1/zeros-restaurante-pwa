# Reglas del negocio · Restaurante José

Documento vivo: describe **cómo trabaja el restaurante**. Toda interfaz nueva debe respetarlo.
Si algo cambia en el negocio, se actualiza aquí primero.

## 1. Carta
- Productos agrupados en **categorías** (Entradas, Sopas, Segundos, Bebidas…).
- Admin crea/edita. Admin, cocina y caja pueden marcar un producto **Agotado**.
- Los productos de la carta se pueden vender **sueltos** en su categoría (también los del menú).

## 2. Menú (plato fuerte)
- **Menú = 1 Entrada o Sopa + 1 Segundo**. Precio **fijo: S/ 11.00** (configurable por negocio).
- Cada producto tiene un **tipo para menú**: `entrada` (entrada o sopa), `segundo` o ninguno.
- **Menú del día:** las entradas y segundos cambian a diario. Temprano, el **admin activa** los productos
  que forman el menú de hoy. Solo esos aparecen en la categoría Menú.
- El **refresco** viene incluido y **no se registra** en el sistema (el mozo lo entrega).
  Bebidas aparte (p. ej. chicha 1 L) se piden en la categoría Bebidas.
- **Para llevar / recojo en local / delivery:** cada **menú** y cada **plato a la carta** va en descartable y cuesta
  **S/ 1 más por unidad**. Se agrega **automáticamente** un ítem aparte en el pedido:
  **"Descartable para llevar" — S/ 1.00** × (menús + platos). Las **bebidas no** pagan descartable.
  En mesa (comer en local) no se cobra.

## 3. Interfaz del mozo (toma de pedido)
- Todo en **cards**: primero **categorías**, al entrar, sus **productos**. Un toque agrega el producto.
- Ejemplo: Bebidas → Gaseosa Inka Cola.
- La categoría **Menú** se muestra como una card más, pero dentro tiene **2 secciones**:
  1. **Entradas / Sopas** del menú de hoy.
  2. **Segundos** del menú de hoy.
- Cada plato del menú lleva **su propia nota** (una para la entrada, otra para el segundo).
- Solo se puede **agregar el menú** si eligió **exactamente 1 entrada/sopa y 1 segundo**; si no, el botón queda deshabilitado.
- El mozo envía el pedido y llega a cocina **en tiempo real**.
- La barra **"N por enviar · S/ total"** queda **fija abajo** de la pantalla.
- Botón **Para llevar** con 2 opciones:
  - **Recojo en local**: pide el nombre del cliente.
  - **Delivery**: pide nombre (obligatorio); teléfono, dirección y referencia son opcionales (salen en el ticket).
  - El **nombre se autocompleta** con clientes que ya pidieron para llevar (últimos 6 meses) o tienen fiado; al elegirlo
    se llenan su último teléfono y dirección (editables).
  Ambos cobran descartable.
- **Cambiar de mesa** (admin y mozo): si el cliente se cambia de sitio, el pedido pasa a una **mesa libre** con todo
  (platos, cocina, lo listo). La anterior queda libre. No se unen mesas ocupadas. Función `cambiar_mesa` (0020).

## 4. Cocina
- Cada producto se prepara y sale **listo para entregar**.
- **Productos que no pasan por cocina** (p. ej. gaseosa de 1 L): en Carta se apaga **"Se prepara en cocina"**.
  Cocina no los ve; el mozo los lleva directo y quedan **Entregados** al registrar el pedido. Se cobran normal.
- Un menú llega **desglosado**: 1 entrada + 1 segundo, como platos separados.
- Pantalla **ordenada por llegada** (el más antiguo primero), pensada para mirarse, no para manipularse.
- **Única interacción:** 1 toque en el plato cuando sale → pasa a **Listo**
  (para llevar a la mesa, alistar para delivery o para recojo en local).
- Cada tarjeta muestra la **foto del plato** si el producto tiene una; si no, se ve solo el texto.
- Botón **"Quedan pocos"**: cocina indica cuántas porciones quedan de un plato (ver §18).
- Arriba, un **resumen** con los **6 platos más pedidos** en ese momento (cantidad y nombre, de mayor a menor),
  sumando mesas, recojo, delivery y menú. Baja solo al marcar platos como Listo.

## 5. Comprobantes
- Por ahora **solo ticket** interno (sin boleta/factura electrónica).

## Modelo técnico acordado (resumen)
- `negocios.precio_menu` (default 11.00) · `negocios.precio_descartable` (default 1.00).
- `productos.tipo_menu`: `entrada` | `segundo` | null · `productos.menu_fecha`: fecha en que está en el menú
  (está en el menú de hoy si `menu_fecha = hoy`; así se reinicia solo cada día).
- En `pedido_items`, el menú se guarda como un ítem **"Menú" (S/ 11)** con 2 **ítems hijos** (`item_padre_id`)
  a precio 0: la entrada y el segundo. **Cocina ve los hijos**; caja cobra el ítem padre.
- El descartable es un ítem con `es_descartable = true` (no va a cocina).
- `productos.lleva_descartable` (default true; false en bebidas) decide qué productos suman descartable.
- `productos.prepara_cocina` (default true): si es false, el ítem entra como `entregado` (trigger `t_items_sin_cocina`).

## 6. Pantallas por rol (inicio)
- **Admin** → **Dashboard** · **Mozo** → **Mesas** · **Cocina** → **Cocina** · **Caja** → **Caja**.
- Cocina: cards grandes por plato con destino (Mesa 5 / Llevar: Juan), cantidad, nota y minutos de espera
  (verde < 5 min, amarillo 5–9:59 min, rojo desde 10 min). Sonido al llegar platos nuevos (se puede apagar).
  Tras tocar "Listo" hay 5 s para **Deshacer**.

## 7. Caja
- Se trabaja por **turno**: abrir caja con efectivo inicial → cobrar → cerrar con arqueo (efectivo contado vs esperado).
- Sin caja abierta **no se cobra**.
- Pago **mixto**: **Efectivo**, **Yape / Plin** (un solo método) o **Fiado**; deben sumar el total exacto. En efectivo se calcula el **vuelto**.
- **Fiado:** se elige o escribe el cliente que queda debiendo. Caja → pestaña **Fiados** muestra cuánto debe cada uno y el
  pendiente total; ahí se registra cuando paga (todo o parte). El cierre de caja lista los fiados pendientes.
  El fiado **no** suma al efectivo esperado; el pago de una deuda en efectivo **sí**.
- La vista de cobro es tipo **boleta simple**: cantidad, producto y subtotal (sin notas ni detalle del menú).
- Las mesas que **pidieron la cuenta** aparecen primero. Al cobrar, la mesa queda **libre**.
- Caja/admin pueden **anular ítems** antes de cobrar (un menú se anula con su entrada y segundo; el descartable se recalcula solo).
- **Ticket interno de 80 mm** (se imprime al cobrar, se puede reimprimir).
- Efectivo esperado = inicial + cobros en efectivo + deudas cobradas en efectivo − gastos pagados de caja.
- "Imprimir ticket al cobrar" viene **apagado** por defecto.

## 8. Negocio y usuarios (solo admin)
- **Datos y precios:** nombre, RUC, dirección y teléfono (salen en el ticket), precio del menú y del descartable.
- **Usuarios:** el admin crea cuentas (nombre, correo, contraseña, rol), cambia el rol, la contraseña o el nombre,
  y desactiva a quien ya no trabaja (no se borra: sus pedidos quedan registrados).
- Si el correo ya tiene cuenta (p. ej. trabaja en otro negocio), solo se agrega a este negocio con el rol elegido.
- Un negocio **nunca** se queda sin administrador activo. El admin no puede cambiar su propio rol.
- **Nuevo negocio:** el admin crea otro negocio y queda como su administrador (multi-negocio).

## 9. Despacho (recojo en local y delivery)
- Flujo: **En cocina → Listo para entregar → En camino** (solo delivery) **→ Entregado**.
- Pasa a **Listo** solo, cuando cocina marca listos todos sus platos (si se agregan platos, vuelve a En cocina).
- Mozo y caja marcan **Salió** (delivery) y **Entregado**. Delivery: botones para llamar, WhatsApp y ver la dirección en el mapa.
- Es independiente del cobro: cada tarjeta muestra **Pagado** o **Por cobrar** (pago contra entrega).
- Cocina distingue el tipo con una **franja de color** arriba de cada plato: **Mesa N** (primario), **Recojo en local** (secundario) y **Delivery** (info), con el nombre del cliente debajo.

## 10. Gastos
- Categorías configurables por el admin (por defecto: Mercado/insumos, Gas, Luz, Agua, Sueldos, Alquiler, Descartables, Mantenimiento, Otros).
- Cada gasto: monto, categoría, detalle, proveedor, fecha y método (Efectivo / Yape-Plin).
- **"Sale de la caja de hoy"** (solo con caja abierta): los gastos en **efectivo** marcados así se restan del efectivo esperado al cerrar.
  Alquiler, sueldos, etc. pagados aparte se registran con el switch apagado.
- Un gasto de una **caja ya cerrada** no se puede editar ni eliminar (no se altera el arqueo).
- Pantalla Gastos: periodo (hoy, semana, mes, fechas), total, de caja vs aparte, resumen por categoría y lista por día.
- Desde Caja hay un botón rápido **Gasto**.

## 11. Dashboard y reportes (solo admin)
- Periodos: hoy, últimos 7 días, mes en curso o fechas; cada indicador se compara con el periodo anterior de igual duración.
- **Ventas** = pedidos cobrados (incluye fiado), por la fecha del pedido. **Ganancia** = ventas − gastos del periodo.
- Pedidos, ticket promedio, menús vendidos, descartables cobrados y fiado pendiente (total actual).
- Gráficos: ventas vs gastos por día, horas pico, métodos de pago, lo más vendido (marcando lo que salió en menú),
  ventas por tipo de pedido, ventas por mozo y gastos por categoría.

## 12. Plano del salón (Vue Flow)
- Cada **zona** tiene su plano. Mesas con **forma** (cuadrada, redonda, rectangular) y **tamaño** (chica, mediana, grande).
- **Elementos fijos** para orientarse: barra, cocina, caja, entrada, baños, pared, planta, texto.
- **Admin** (Salón y mesas → Plano): arrastra mesas y elementos (se alinean a una cuadrícula de 10 px), cambia forma/tamaño,
  agrega o quita elementos y pulsa **Guardar plano**. Las mesas nuevas aparecen acomodadas en cuadrícula hasta ubicarlas.
- **Mozo y caja** (Mesas → botón Plano): ven el plano con el **estado en vivo** (mismos colores, total, minutos, 🔔 listos);
  tocar una mesa abre su pedido. Zoom y desplazamiento, pero no pueden mover nada. La vista elegida se recuerda en el equipo.

## 13. Reportes (solo admin) — menú desplegable Reportes ▸ Ventas / Gastos

### Ventas
- Filtros: Hoy, Ayer, Esta semana, Este mes, Mes anterior o fechas; tipo de pedido (Mesa, Recojo, Delivery); método (Efectivo, Yape, Fiado).
- Resumen: total vendido, en efectivo, en Yape y lo que quedó fiado; cruce tipo × método.
- **Dinero recibido** = ventas cobradas + deudas de fiado cobradas en el periodo (efectivo y Yape por separado).
- Detalle por pedido (fecha, hora, N°, tipo, mesa/cliente, mozo, total y desglose de pago).
- Exporta a **Excel** (hojas Resumen, Ventas con filtros y totales, Cobros de fiado) y **PDF** (A4 horizontal con número de página).
- La fecha de la venta es la del pedido. Rango máximo: un año.

### Gastos
- Distinto de la pantalla **Gastos** (registro diario de caja/admin): aquí se **analiza y exporta**.
- Filtros: periodo, categorías (varias), método (Efectivo/Yape), origen (De caja / Pagado aparte), búsqueda por proveedor o detalle.
- Resumen: total, de caja, aparte, promedio por día; por categoría (con %) y por proveedor; detalle.
- Exporta a **Excel** (Resumen + Gastos con filtros y total) y **PDF** (A4 vertical).

## 14. Carga y conexión (experiencia en el celular)
- **Barra de carga** fina arriba cuando una página o datos tardan más de 150 ms.
- **Al volver a la app** tras 30 s o más (pantalla bloqueada, otra app): renueva la sesión y reconecta el tiempo real
  antes de que el usuario toque algo; luego recarga los datos de la pantalla una sola vez.
- **Aviso de conexión** (abajo, centrado): Sin internet · Servidor sin respuesta · Conexión lenta (5 s) ·
  Reconectando en vivo · Conexión restablecida.
- Las **lecturas** se reintentan una vez; las **escrituras** (pedidos, cobros) nunca se repiten solas para no duplicar.
  Tiempo máximo por petición: 15 s.
- Tras iniciar sesión se **precargan** en segundo plano las pantallas del rol → cambiar de página es instantáneo.
- Si se publicó una versión nueva y falta el archivo de una página, la app recarga esa ruta sola.

## 15. Personal y roles en la operación actual
- **Mozo-cajero** (rol **Caja**, celular): entra a **Mesas**; toma pedidos de mesa, recojo y delivery; **cobra dentro del pedido**
  (botón "Cobrar") o desde la pantalla Caja si el cliente se acerca. Abre y cierra caja. Sin comprobante (ticket opcional, apagado).
- **Cocina (2)** (rol **Cocina**, 1 PC/monitor): cola por llegada, 1 toque = Listo.
- **Runner** (rol **Despacho**, 1 PC en la pasada): pantalla **Pasada** (con el menú lateral, para ir a otras páginas):
  - **Salón:** plano grande (mesas con platos listos laten) + lista **"Para llevar ahora"** (el más antiguo primero; color por
    minutos desde que salió: verde < 2, amarillo 2–5, rojo > 5). ✓ por plato o **"Llevé todo"** por mesa. Tocar una mesa muestra su detalle.
  - **Delivery:** En cocina (avance x de y) → Listo para empacar (checklist) → **Con el repartidor** → Entregado.
    El repartidor es un ayudante **sin usuario**: el runner marca "Salió" y "Entregado". Muestra **"Cobrar al entregar S/ X"** si no está pagado.
  - **Recojo:** En cocina → Listo para recoger (botón **Avisar** por WhatsApp si dejaron teléfono) → Entregado.
  - Sonido al salir un plato de cocina; 5 s para **Deshacer** cada acción.
- **Admin:** Menú de hoy, gastos, reportes. Cuando haya cajero dedicado: a él rol **Caja**, al mozo rol **Mozo**.
- **Primera carga** de cada pantalla: **esqueleto** (siluetas grises con la forma de la pantalla) en lugar de vacío.
  Las actualizaciones en vivo posteriores no lo vuelven a mostrar.
- **Al volver tras inactividad** (≥ 30 s): se ve lo último, atenuado, con la etiqueta **"Actualizando…"** y los toques bloqueados
  hasta que llegan los datos nuevos (normalmente < 1 s; máximo 6 s por seguridad).

## 16. Colores e íconos de pedidos (en todo el sistema)
- **Tipo:** Mesa = primario 🪑 · Recojo en local = secundario 🏪 · Delivery = info 🛵 (franja de color en Cocina y Caja).
- **Estado para caja:** Pidió la cuenta (amarillo, urgente) · En consumo (gris) · En cocina (gris) · Listo para entregar (verde) ·
  En camino (info) · Entregado · falta cobrar (amarillo, urgente) · Pagado (verde).
- Caja ordena: **urgentes primero** (borde amarillo), luego listos, luego por antigüedad; filtro por tipo con contador.
- Definido en `src/utils/estilosPedido.ts` (usarlo en pantallas nuevas).

## 17. Ampliación para clientes (planteamiento aprobado el 23/12/2026)
**Tipos de cliente**
- **Invitado** (sin cuenta): ve la carta por QR; **no pide** desde el celular, le pide al mozo.
- **Registrado** (correo o Google, consentimiento obligatorio, Ley 29733): pide **Recojo** y **Delivery** online,
  ve el estado en vivo, historial, direcciones y su **"Mi código"** (QR personal; DNI **opcional**) para identificarse en caja/mozo.
- Los clientes **no** van en `miembros` (eso es solo personal). Se relacionan por `clientes.usuario_id`.

**Reglas**
- **Mesa no cambia:** un pedido por mesa, lo toma el mozo. El QR de mesa es **solo para ver la carta**. Mesa compartida: fuera por ahora.
- **Pedidos online = solo Recojo y Delivery.** Entran **"Por confirmar"**; el personal los **acepta** antes de cocina.
  El cliente solo puede **cancelar** mientras esté "Por confirmar".
- **Pago:** contra entrega. Fiado solo si caja lo asigna (nunca el cliente).
- **Horario** de pedidos online: **8:00–17:00** (recojo y delivery). Recojo en **franjas de 15 min**.
- **Delivery por distancia:** el cliente escribe la dirección; el personal **elige el tramo** al aceptar. Tramos y precios
  **editables por el admin** (ej.: 0–2 km, 2–4 km… con radio máximo) + **pedido mínimo**.
- **Multi-negocio:** una cuenta de cliente; historial y (futuros) puntos **separados por negocio**.
- **Fidelización:** se define después; desde ya cada venta guarda su cliente.

**Fases**
0. Despliegue (HTTPS, dominio) · 1. Carta pública + QR por mesa · 2. Cuentas de cliente y "Mi código" ·
3. Pedidos online de recojo · 4. Delivery online (tramos) · 5. Historial (15 días y completo) · 6. Fidelización.

### Fase 1 implementada: carta pública + QR
- Links: `/carta/<negocio>` (QR general) y `/carta/<negocio>/m/<código>` (QR de mesa, muestra "Mesa N").
- La carta se lee con la función `carta_publica()`: solo datos públicos; refresca disponibilidad cada 30 s.
- Muestra: menú del día, **destacados y promociones**, categorías, buscador, fotos, precios, agotados. Invitado: "llama a tu mozo".
- Admin: link de la carta y horario en **Negocio y usuarios**; **QR de mesas** (ver, descargar, imprimir 6 por A4, regenerar) en **Salón y mesas**;
  **Destacado** y **Precio de promoción + fecha fin** en cada producto.
- La **promoción vigente también se cobra** en los pedidos del mozo (enviar_pedido usa el precio de promo).
- `VITE_PUBLIC_URL` en `.env` define la dirección de los QR al publicar (vacío = dirección actual).

## 18. Stock (opcional por producto)
- **Sin stock indicado = sin límite.** Se indica en Carta (chip "Stock") o, en cocina, con **"Quedan pocos"**.
- **No pasa por cocina (gaseosas):** unidades que continúan día a día. Las ajustan **admin y caja**.
- **Platos de cocina:** porciones que quedan para **pedidos nuevos**; valen **solo ese día**. También las ajusta **cocina**.
- Se descuenta al **enviar** el pedido (no al cobrar). Un plato pedido en menú y a la carta sale del mismo stock.
- **Nunca bloquea la venta:** el mozo ve "Quedan N" o "Sin stock" y decide. Puede quedar **negativo** (se vendió más de lo contado).
  Para impedir la venta se usa **Agotado**.
- **Carta pública:** con stock 0 el cliente ve **Agotado**; nunca ve cuántos quedan.
- **Al anular:** la gaseosa vuelve siempre; un plato, solo si cocina aún no lo marcó Listo.
- Técnico: `productos.stock` + `stock_fecha` (con fecha = vale solo ese día), función `ajustar_stock`, migración 0019.
- Después (fase C): ingresos por compra, mermas, historial y alerta de stock bajo.
