# Mis Finanzas

App web de finanzas personales. Funciona en PC y celular, se puede instalar como app y guarda los datos **solo en tu dispositivo** (no hay servidor ni cuentas).

## Qué hace

- **Resumen**: alertas, dinero en cuentas, deuda en tarjetas, metas y próximos pagos. Debajo eliges **qué resumen quieres ver: Diario, Semanal, Quincenal, Mensual o Anual** (con flechas para ver periodos anteriores), o **📅 elige en el calendario de una fecha a otra** (o con atajos: últimos 7, 15 o 30 días, este mes). Nunca se pueden elegir ni ver fechas después de hoy: un periodo que aún no termina se muestra hasta hoy. Cada reporte incluye:
  - Ingresos, gastos y balance, comparados con el periodo anterior (▲/▼ %), y un resumen en una frase.
  - Gasto promedio por día, días que faltan, gasto más grande y la categoría con más gasto.
  - Gráficos: gastos por categoría, día por día (o mes por mes en el año) y los últimos 6 periodos.
  - Mayores gastos y movimientos del periodo.
- **Movimientos**: añadir, editar y eliminar; buscar y filtrar por tipo o por cuenta. Cada gasto o ingreso puede ir ligado a una cuenta o tarjeta.
- **Pagos programados** 📅 (pestaña Pagos): pago del carro, alquiler, hipoteca, luz, internet, colegiatura… con plantillas de un toque.
  - **🔔 Recordarme**: te avisa X días antes y tú lo marcas con **✔ Pagado** (con opción de deshacer). Si no lo marcas, aparece como vencido.
  - **🔁 Registrar solo**: se anota como gasto en su fecha sin hacer nada (ideal para suscripciones o el sueldo).
  - **Cuotas**: número total de pagos y pagos ya hechos (p. ej. 14 de 36 del carro), con lo que falta por pagar.
  - **📅 Calendario**: cada pago, o todos juntos con el botón "Todo al calendario", se añaden a la agenda del celular con recordatorio.
- **Cuentas de banco** 🏦: con el nombre que quieras, tipo (nómina, ahorro, efectivo…), moneda y saldo. Transferencias entre cuentas.
- **Tarjetas de crédito** 💳: nombre, red, límite, deuda, **día de corte** y **día límite de pago**. Muestra lo que debes pagar del último corte, lo disponible y el % de uso. Botón **Pagar** desde una cuenta.
- **Alarmas de tarjeta** 🔔:
  - Avisos dentro de la app (y notificaciones del navegador, si las activas) unos días antes del corte y del pago.
  - **📅 Calendario**: descarga un archivo `.ics` que añade el corte y el pago de cada mes a la agenda de tu celular o PC, con recordatorio. Es la forma de tener la alarma aunque la app esté cerrada.
- **Metas de ahorro** 🎯: cuánto quieres juntar, para cuándo, aportes y retiros, y cuánto ahorrar al mes para llegar.
- **Control de gastos** 🧮: límite total de gasto del mes, ritmo de gasto (promedio diario, proyección, cuánto puedes gastar por día), comparación con el mes anterior y presupuesto por categoría.
- **Monedas**: todas las del continente americano y el euro. Cada cuenta, tarjeta o meta puede tener su moneda; los totales se convierten a tu moneda principal con el tipo de cambio que pongas en Ajustes.
- **Ajustes** (⚙️ arriba a la derecha): moneda, tipos de cambio, notificaciones, categorías, respaldo `.json`, exportar a Excel `.csv` y datos de ejemplo.

## Cómo abrirla

```powershell
node server.js
```

Luego abre http://localhost:5173. En Chrome/Edge aparece el botón **Instalar** en la barra de direcciones.

> Los datos viven en el navegador: si borras los datos del navegador, se pierden. Usa **Ajustes → Descargar respaldo** de vez en cuando.

## Archivos

| Archivo | Para qué |
|---|---|
| `index.html` | Estructura de las pantallas y formularios |
| `styles.css` | Diseño (claro/oscuro, móvil) |
| `js/data.js` | Datos, monedas, guardado y utilidades |
| `js/logic.js` | Recurrentes, saldos, ciclo de tarjetas, metas, alertas y calendario |
| `js/views.js` | Lo que se dibuja en cada pestaña |
| `js/main.js` | Formularios, botones e inicio |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | Instalación como app, uso sin conexión y notificaciones |
| `server.js` | Servidor local mínimo, sin dependencias |
