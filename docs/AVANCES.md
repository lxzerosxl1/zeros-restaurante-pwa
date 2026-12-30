# Avances del proyecto · Restaurante José

**Para retomar, empieza aquí.** Resume qué está hecho, qué falta comprobar y qué sigue.
Las reglas del negocio están en [`NEGOCIO.md`](NEGOCIO.md); el despliegue, en [`DESPLIEGUE.md`](DESPLIEGUE.md).

_Última actualización: 28/12/2026_

## 1. Antes de seguir (comprobar)

- [ ] **Migraciones 0018 y 0019 ejecutadas en Supabase.** El código que las usa ya está en GitHub desde el 28/12:
      sin ellas, **guardar un producto o indicar stock da error**. Ejecutar en SQL Editor, primero `0018` y luego `0019`.
      Para saber si ya están (debe devolver 3 filas):

  ```sql
  select column_name from information_schema.columns
   where table_name = 'productos' and column_name in ('prepara_cocina', 'stock', 'stock_fecha');
  ```

- [ ] **"Se prepara en cocina" apagado en las gaseosas** y demás productos que el mozo lleva directo.
      Todos los productos empiezan encendidos. Si queda encendido, su stock se borra al día siguiente.
- [ ] **`pnpm build` sin errores** y Netlify publicado con el último commit.
- [ ] **Pruebas con datos reales** (hasta ahora se probó con datos de ejemplo y una base de prueba):
  - [ ] Gaseosa con stock 3: vender 1 (queda 2), anularla (vuelve a 3).
  - [ ] Pedido con gaseosa y un plato: en Cocina solo sale el plato.
  - [ ] Cocina → "Quedan pocos": poner 2 a un plato; el mozo ve "Quedan 2".
  - [ ] Plato con stock 0: el mozo puede venderlo; en la carta pública sale "Agotado".
  - [ ] Subir una foto del celular: en Storage queda como `.webp` y pesa mucho menos.
  - [ ] Carta pública abierta desde un celular con el QR.

## 2. Estado por partes

| Parte | Estado |
|---|---|
| Operación: carta, menú del día, mozo, cocina, caja, fiados, gastos, despacho, pasada | Hecho |
| Dashboard, reportes (Excel y PDF), plano del salón, usuarios y roles | Hecho |
| Fase 0: despliegue en Netlify | Hecho |
| Fase 1: carta pública y QR por mesa | Hecho |
| Rediseño de la carta pública, fotos livianas, mejoras de Cocina | Hecho, falta prueba real |
| Productos que no pasan por cocina (0018) | Hecho, SQL ejecutado, falta prueba real |
| Stock, fases A y B (0019) | Hecho, SQL ejecutado, falta prueba real |
| Carta pública estilo pizarra (crema, verde, amarillo) y "Exportar carta en foto" para el estado de WhatsApp | Hecho 28/12, falta prueba real |
| **Fase 2: cuentas de cliente y "Mi código"** | **Siguiente** |
| Fase 3: pedidos online de recojo | Pendiente |
| Fase 4: delivery online por tramos | Pendiente |
| Fase 5: historial del cliente | Pendiente |
| Stock, fase C: compras, mermas, historial y alerta de stock bajo | Pendiente, tras unas semanas de uso |
| Fase 6: fidelización | En definición |
| Dominio propio (obliga a reimprimir los QR) | En definición |

## 3. Qué se hizo del 26 al 28/12/2026

### Carta pública (`/carta/<negocio>`)
- Diseño nuevo pensado para el celular: recomendados con foto, menú del día, categorías fijas arriba,
  buscador que ignora tildes, ficha del plato y barra inferior (Inicio, Menú, Carta, Buscar).
- Agotados al final de cada lista. Sin internet al abrir: mensaje con botón Reintentar.
- **Excepción a `AGENTS.md`:** usa una paleta propia, no los colores del tema. Está al inicio de los estilos de la página.
- Archivo: `src/pages/CartaPublicaPage.vue`.

### Fotos livianas
- Se comprimen antes de subir (WebP, máx. 800 px). Se aceptan hasta 10 MB; el bucket admite 2 MB ya comprimidas.
- La PWA las guarda en el celular (300 fotos, 60 días). Solo funciona en la versión compilada, no con `pnpm dev`.
- Las fotos subidas antes no cambian solas: hay que volver a subirlas.
- Archivos: `src/utils/imagen.ts`, `src/services/carta.ts`, `src/components/ProductoDialog.vue`, `vite.config.ts`.

### Cocina
- Foto del plato en cada tarjeta. Se quitó el título y el contador; en su lugar hay un resumen con los
  6 platos más pedidos (cantidad y nombre).
- Botón **"Quedan pocos"**.
- Archivos: `src/pages/CocinaPage.vue`, `src/services/cocina.ts`, `src/components/QuedanPocosDialog.vue`.

### Productos que no pasan por cocina (migración 0018)
- Interruptor **"Se prepara en cocina"** en cada producto (`productos.prepara_cocina`, encendido por defecto).
- Apagado: el ítem entra como `entregado` (trigger `t_items_sin_cocina`). Cocina no lo ve, se cobra normal
  y no demora el recojo ni el delivery. En el carrito de mesa, el mozo ve "Llévalo tú".

### Stock (migración 0019)
- Reglas completas en `NEGOCIO.md` §18. En la base:
  - `productos.stock` y `productos.stock_fecha` (con fecha = vale solo ese día).
  - Descuento y devolución con triggers en `pedido_items` (`t_items_stock`, `t_items_stock_devolver`).
  - El stock se cambia **solo** con la función `ajustar_stock`, que revisa el rol.
- En la app, leer siempre el stock con `stockDe()` de `src/services/carta.ts`, no directo: descarta el de días anteriores.
- Archivos: `src/components/StockDialog.vue`, `src/components/CatalogoMozo.vue`, `src/composables/useCarrito.ts`,
  `src/pages/CartaPage.vue`, `src/pages/PedidoPage.vue`.

## 4. Decisiones tomadas

- **Stock 0 no bloquea la venta:** el mozo solo ve el aviso y el stock puede quedar negativo. Para impedir la venta se usa **Agotado**.
- **Al anular:** la gaseosa vuelve siempre al stock; un plato, solo si cocina aún no lo marcó Listo.
- **Quién ajusta:** admin y caja, todo; cocina, solo sus platos.
- **El cliente** solo ve "Agotado", nunca cuántos quedan.
- **Fase 2 en adelante:** reglas aprobadas el 23/12/2026 en `NEGOCIO.md` §17.

## 5. Lo siguiente: Fase 2

Según `NEGOCIO.md` §17:
- Registro del cliente con correo o Google, con consentimiento obligatorio (Ley 29733).
- "Mi código": QR personal para identificarse en caja o con el mozo. DNI opcional.
- Los clientes **no** van en `miembros` (es solo para personal): se relacionan por `clientes.usuario_id`.
- Una sola cuenta de cliente, con historial separado por negocio.

Antes de programar, preparar el plan y confirmarlo con Pablo.

## 6. Cómo trabajar

- **Dos PC (casa y trabajo):** `git pull` al empezar; commit y push al terminar.
- Después del pull, `pnpm install` si cambió `package.json`. El `.env` y el `NPM_TOKEN` no viajan por git: cada PC tiene los suyos.
- **Migraciones:** se ejecutan a mano en Supabase, en orden y **antes** de publicar el código que las usa.
  La próxima es la `0021` (la `0020` es cambiar de mesa).
- Al cerrar cada avance, actualizar este documento y, si cambia una regla, `NEGOCIO.md`.
