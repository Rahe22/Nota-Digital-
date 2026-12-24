/* ═══════════════════════════════════════════════════════
   NOTA DE REMISIÓN — Lógica Completa + IndexedDB + Pistola Bluetooth
   + Supabase (Login, Roles, Realtime) + WhatsApp Mejorado
   + Venta Rápida (POS) + Gestión de Cuenta y Contraseñas
   + Ticket PNG 58mm (384px) con Visor Modal para iPhone + Express Thermal Print
   ═══════════════════════════════════════════════════════ */

const KEYS = {
  NOTAS: 'nota_remision_historial_v1',
  COTIZACIONES: 'nota_remision_cotizaciones_v1',
  BORRADOR: 'nota_remision_borrador_v1',
  CATALOGO: 'nota_remision_catalogo_v1',
  CLIENTES: 'nota_remision_clientes_v1',
  GASTOS: 'nota_remision_gastos_v1',
  CONFIG: 'nota_remision_config_v1',
};

/* ─── MOTOR DE ALMACENAMIENTO INDEXEDDB (SIN LÍMITE DE 5 MB) ─── */
const NotaDB = (() => {
  const DB_NAME = 'NotaRemisionDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'kv_store';
  const cache = new Map();
  let dbInstance = null;

  function abrirDB() {
    return new Promise((resolve) => {
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = (e) => {
        dbInstance = e.target.result;
        resolve(dbInstance);
      };
      req.onerror = () => resolve(null);
    });
  }

  function leerTodosIDB(db) {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const reqKeys = store.getAllKeys();
        const reqVals = store.getAll();
        tx.oncomplete = () => {
          const keys = reqKeys.result || [];
          const vals = reqVals.result || [];
          keys.forEach((k, i) => cache.set(k, vals[i]));
          resolve(true);
        };
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  function escribirIDB(key, valor) {
    if (!dbInstance) return Promise.resolve(false);
    return new Promise((resolve) => {
      try {
        const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(valor, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  function eliminarIDB(key) {
    if (!dbInstance) return Promise.resolve(false);
    return new Promise((resolve) => {
      try {
        const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (e) {
        resolve(false);
      }
    });
  }

  async function init() {
    const db = await abrirDB();
    if (db) {
      await leerTodosIDB(db);
    }
    const todasLasKeys = Object.values(KEYS);
    for (const k of todasLasKeys) {
      if (!cache.has(k)) {
        try {
          const raw = localStorage.getItem(k);
          if (raw !== null) {
            const parsed = JSON.parse(raw);
            cache.set(k, parsed);
            if (db) await escribirIDB(k, parsed);
          }
        } catch (e) {}
      }
    }
  }

  function get(key, fallback) {
    if (cache.has(key)) {
      const val = cache.get(key);
      return val !== undefined && val !== null ? val : fallback;
    }
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        cache.set(key, parsed);
        return parsed;
      }
    } catch (e) {}
    return fallback;
  }

  function set(key, valor) {
    cache.set(key, valor);
    escribirIDB(key, valor);
    try {
      localStorage.setItem(key, JSON.stringify(valor));
    } catch (e) {}
  }

  function remove(key) {
    cache.delete(key);
    eliminarIDB(key);
    try {
      localStorage.removeItem(key);
    } catch (e) {}
  }

  async function clearAll() {
    cache.clear();
    Object.values(KEYS).forEach(k => {
      try { localStorage.removeItem(k); } catch (e) {}
    });
    if (dbInstance) {
      await new Promise((resolve) => {
        try {
          const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).clear();
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch (e) {
          resolve(false);
        }
      });
    }
  }

  return { init, get, set, remove, clearAll };
})();

let estado = {
  notaId: null,
  numero: 1,
  esCotizacion: false,
  cobrada: false,
  cancelada: false,
  ivaActivo: false,
  facturada: false,
  metodoPago: 'efectivo',
  productos: [],
  abonos: [],
  gastoCategoria: '⛽ Combustible',
  editandoGastoId: null,
  editandoClienteIdx: null,
  vistaActual: 'historial',
  tabReporteActual: 'corte',
  fechaCorte: '',
  escanerInstancia: null,
  escanerActivo: false,
  escanerConteo: 0,
  codigoPendienteConfirm: null,
  ultimoCodigoLeido: '',
  ultimoTiempoLeido: 0,
};

/* ─── UTILIDADES ─── */
function hoyISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function sumarDiasISO(fechaISO, delta) {
  const partes = (fechaISO || hoyISO()).split('-');
  const d = new Date(parseInt(partes[0], 10), parseInt(partes[1], 10) - 1, parseInt(partes[2], 10));
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatoMoneda(num) {
  const n = parseFloat(num) || 0;
  return '$' + n.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatoFolio(num) {
  return String(num || 1).padStart(4, '0');
}

function nombreMetodoPago(metodo) {
  if (metodo === 'transferencia') return 'Transferencia';
  if (metodo === 'tarjeta') return 'Tarjeta';
  return 'Efectivo';
}

function generarId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function leerStorage(key, fallback) {
  return NotaDB.get(key, fallback);
}

function guardarStorage(key, valor) {
  NotaDB.set(key, valor);
}

function mostrarToast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 2600);
}

function escaparHTML(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ─── INICIALIZACIÓN (ESPERA A INDEXEDDB) ─── */
document.addEventListener('DOMContentLoaded', async () => {
  await NotaDB.init();
  estado.fechaCorte = hoyISO();
  aplicarConfigVisual();
  inicializarEventos();
  cargarBorradorOInicializar();
  actualizarBadgesPendientes();
});

function aplicarConfigVisual() {
  const cfg = leerStorage(KEYS.CONFIG, { nombre: '', mensaje: 'Gracias por su compra.', folioInicial: 1, logoUrl: '' });
  const logoImg = document.getElementById('logoImg');
  const logoPlaceholder = document.getElementById('logoPlaceholder');

  if (cfg.logoUrl && cfg.logoUrl.trim()) {
    logoImg.src = cfg.logoUrl.trim();
    logoImg.style.display = 'block';
    logoPlaceholder.style.display = 'none';
  } else if (cfg.nombre && cfg.nombre.trim()) {
    logoImg.style.display = 'none';
    logoPlaceholder.style.display = 'flex';
    logoPlaceholder.innerHTML = `
      <span class="logo-icon">🏢</span>
      <span class="logo-placeholder-text" style="font-size:14px;color:#2B3A8F">${escaparHTML(cfg.nombre)}</span>
      <span class="logo-hint">Editar en ☰ → Configuración</span>
    `;
  } else {
    logoImg.style.display = 'none';
    logoPlaceholder.style.display = 'flex';
    logoPlaceholder.innerHTML = `
      <span class="logo-icon">🏢</span>
      <span class="logo-placeholder-text">Logo de tu empresa</span>
      <span class="logo-hint">Configurar en ☰ → Configuración</span>
    `;
  }
}

function siguienteFolioDisponible() {
  const cfg = leerStorage(KEYS.CONFIG, { folioInicial: 1 });
  const historial = leerStorage(KEYS.NOTAS, []);
  const maxHist = historial.reduce((max, n) => Math.max(max, parseInt(n.numero, 10) || 0), 0);
  return Math.max(parseInt(cfg.folioInicial, 10) || 1, maxHist + 1);
}

function siguienteFolioCotizacion() {
  const cots = leerStorage(KEYS.COTIZACIONES, []);
  const maxCot = cots.reduce((max, c) => Math.max(max, parseInt(c.numero, 10) || 0), 0);
  return maxCot + 1;
}

function cargarBorradorOInicializar() {
  const borrador = leerStorage(KEYS.BORRADOR, null);
  if (borrador && !borrador.cobrada && !borrador.cancelada) {
    cargarNotaEnEditor(borrador);
  } else {
    accionNuevaNota(true);
  }
}

function accionNuevaNota(silencioso = false) {
  estado.notaId = generarId();
  estado.numero = siguienteFolioDisponible();
  estado.esCotizacion = false;
  estado.cobrada = false;
  estado.cancelada = false;
  estado.ivaActivo = false;
  estado.facturada = false;
  estado.metodoPago = 'efectivo';
  estado.abonos = [];
  estado.productos = [{ id: generarId(), codigo: '', nombre: '', cantidad: 1, precioUnitario: '' }];

  document.getElementById('clienteNombre').value = '';
  document.getElementById('clienteTelefono').value = '';
  document.getElementById('clienteVendedor').value = '';
  document.getElementById('clienteDireccion').value = '';
  document.getElementById('clienteEmail').value = '';
  document.getElementById('clienteFecha').value = hoyISO();
  document.getElementById('ivaToggle').checked = false;
  document.getElementById('fiscalRFC').value = '';
  document.getElementById('fiscalCP').value = '';
  document.getElementById('fiscalRegimen').value = '';
  document.getElementById('facturadaToggle').checked = false;
  document.getElementById('anticipoInput').value = '';
  document.getElementById('observaciones').value = '';

  actualizarUIEstadoNota();
  renderProductos();
  recalcularTotales();
  guardarBorrador();
  if (!silencioso) mostrarToast('📝 Nueva nota lista');
}

function cargarNotaEnEditor(nota) {
  estado.notaId = nota.id || generarId();
  estado.numero = nota.numero || siguienteFolioDisponible();
  estado.esCotizacion = !!nota.esCotizacion;
  estado.cobrada = !!nota.cobrada;
  estado.cancelada = !!nota.cancelada;
  estado.ivaActivo = !!nota.ivaActivo;
  estado.facturada = !!nota.facturada;
  estado.metodoPago = nota.metodoPago || 'efectivo';
  estado.abonos = Array.isArray(nota.abonos) ? nota.abonos : [];
  estado.productos = Array.isArray(nota.productos) && nota.productos.length
    ? nota.productos.map(p => ({ ...p }))
    : [{ id: generarId(), codigo: '', nombre: '', cantidad: 1, precioUnitario: '' }];

  const c = nota.cliente || {};
  document.getElementById('clienteNombre').value = c.nombre || '';
  document.getElementById('clienteTelefono').value = c.telefono || '';
  document.getElementById('clienteVendedor').value = c.vendedor || '';
  document.getElementById('clienteDireccion').value = c.direccion || '';
  document.getElementById('clienteEmail').value = c.email || '';
  document.getElementById('clienteFecha').value = c.fecha || hoyISO();

  document.getElementById('ivaToggle').checked = estado.ivaActivo;
  const f = nota.datosFactura || {};
  document.getElementById('fiscalRFC').value = f.rfc || '';
  document.getElementById('fiscalCP').value = f.cp || '';
  document.getElementById('fiscalRegimen').value = f.regimen || '';
  document.getElementById('facturadaToggle').checked = estado.facturada;

  document.getElementById('anticipoInput').value = nota.anticipo || '';
  document.getElementById('observaciones').value = nota.observaciones || '';

  actualizarUIEstadoNota();
  renderProductos();
  recalcularTotales();
}

function actualizarUIEstadoNota() {
  const numBadge = document.getElementById('notaNumBadge');
  if (estado.esCotizacion) {
    numBadge.textContent = 'COT-' + formatoFolio(estado.numero);
    numBadge.style.background = '#5c6bc0';
  } else {
    numBadge.textContent = 'No. ' + formatoFolio(estado.numero);
    numBadge.style.background = '#2B3A8F';
  }

  const badgeCobrada = document.getElementById('cobradaBadge');
  const bannerCobrada = document.getElementById('cobradaBanner');
  const bloqueada = estado.cobrada || estado.cancelada;

  if (estado.cancelada) {
    badgeCobrada.textContent = '✕ CANCELADA';
    badgeCobrada.style.background = '#e74c3c';
    badgeCobrada.style.display = 'inline-block';
    bannerCobrada.style.display = 'block';
    bannerCobrada.querySelector('.cobrada-banner-title').textContent = 'Nota cancelada · Solo lectura';
    bannerCobrada.querySelector('.cobrada-banner-sub').textContent = 'Esta nota fue cancelada y su stock fue devuelto al inventario.';
  } else if (estado.cobrada) {
    badgeCobrada.textContent = '✓ COBRADA';
    badgeCobrada.style.background = '#27ae60';
    badgeCobrada.style.display = 'inline-block';
    bannerCobrada.style.display = 'block';
    bannerCobrada.querySelector('.cobrada-banner-title').textContent = 'Nota cobrada · Solo lectura';
    bannerCobrada.querySelector('.cobrada-banner-sub').textContent = 'Esta nota ya fue cobrada y no puede modificarse.';
  } else if (estado.esCotizacion) {
    badgeCobrada.textContent = '📄 COTIZACIÓN';
    badgeCobrada.style.background = '#5c6bc0';
    badgeCobrada.style.display = 'inline-block';
    bannerCobrada.style.display = 'none';
  } else {
    badgeCobrada.style.display = 'none';
    bannerCobrada.style.display = 'none';
  }

  const idsInputs = [
    'clienteNombre', 'clienteTelefono', 'clienteVendedor', 'clienteDireccion',
    'clienteEmail', 'clienteFecha', 'ivaToggle', 'fiscalRFC', 'fiscalCP',
    'fiscalRegimen', 'facturadaToggle', 'anticipoInput', 'observaciones', 'inputCodigoRapido'
  ];
  idsInputs.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.disabled = bloqueada;
  });

  const btnCodRapido = document.getElementById('btnAgregarPorCodigo');
  if (btnCodRapido) btnCodRapido.disabled = bloqueada;

  document.getElementById('btnAgregarFila').style.display = bloqueada ? 'none' : 'block';
  document.getElementById('btnGuardarCotizacion').style.display = bloqueada ? 'none' : 'block';
  document.getElementById('btnGuardarPendiente').style.display = bloqueada ? 'none' : 'block';
  document.getElementById('btnCobrar').textContent = bloqueada ? '🖨️ REIMPRIMIR TICKET' : '🖨️ COBRAR E IMPRIMIR';

  document.getElementById('btnEfectivo').classList.toggle('active', estado.metodoPago === 'efectivo');
  document.getElementById('btnTransferencia').classList.toggle('active', estado.metodoPago === 'transferencia');
  const btnTarjeta = document.getElementById('btnTarjeta');
  if (btnTarjeta) btnTarjeta.classList.toggle('active', estado.metodoPago === 'tarjeta');

  document.getElementById('fiscalContainer').style.display = estado.ivaActivo ? 'block' : 'none';
  document.getElementById('ivaLabel').textContent = estado.ivaActivo ? 'I.V.A. (16% activo)' : 'I.V.A. (desactivado)';
  document.getElementById('totalIva').style.color = estado.ivaActivo ? '#2B3A8F' : '#aaa';
  document.getElementById('facturadaCheck').textContent = estado.facturada ? '✓' : '○';
}

/* ─── PISTOLA LECTORA BLUETOOTH (HID) / BÚSQUEDA POR CLAVE ─── */
function procesarCodigoRapido() {
  if (estado.cobrada || estado.cancelada) {
    mostrarToast('🔒 Nota bloqueada');
    return;
  }
  const input = document.getElementById('inputCodigoRapido');
  if (!input) return;
  const raw = input.value.trim();
  if (!raw) return;

  const q = raw.toLowerCase();
  const catalogo = leerStorage(KEYS.CATALOGO, []);

  let encontrado = catalogo.find(c => (c.codigo || '').trim().toLowerCase() === q);

  if (!encontrado) {
    encontrado = catalogo.find(c => (c.nombre || '').trim().toLowerCase() === q);
  }

  if (encontrado) {
    agregarProductoANota(encontrado);
    mostrarToast(`🔫 +1 ${encontrado.nombre} (${formatoMoneda(encontrado.precioUnitario)})`);
  } else {
    agregarProductoANota({
      codigo: raw,
      nombre: `Producto ${raw}`,
      precioUnitario: 0,
    });
    mostrarToast(`⚠️ Clave "${raw}" no registrada (agregada con $0.00)`);
  }

  input.value = '';
  input.focus();
}

/* ─── PRODUCTOS EN LA NOTA (CON AUTORRELLENO Y ETIQUETAS CLARAS) ─── */
function renderProductos() {
  const cont = document.getElementById('productosContainer');
  const bloqueada = estado.cobrada || estado.cancelada;

  cont.innerHTML = estado.productos.map((p, idx) => {
    const cant = parseFloat(p.cantidad) || 0;
    const pu = parseFloat(p.precioUnitario) || 0;
    const imp = cant * pu;
    return `
      <div class="producto-item" data-idx="${idx}">
        <div class="producto-desc-row">
          <input type="text" class="producto-nombre-input" placeholder="Descripción del producto o servicio..."
            value="${escaparHTML(p.nombre)}" ${bloqueada ? 'disabled' : ''}
            oninput="actualizarProducto(${idx}, 'nombre', this.value)"
            onfocus="mostrarSugerenciasProducto(${idx}, this.value)" />
          ${bloqueada ? '' : `<button type="button" class="btn-eliminar-fila" onclick="eliminarProducto(${idx})" title="Quitar">✕</button>`}
        </div>
        <div class="sugerencias-wrapper" id="sug_${idx}" style="display:none"></div>
        <div class="producto-nums-row" style="align-items:flex-end;gap:8px">
          <div style="display:flex;flex-direction:column;gap:2px;width:64px">
            <span style="font-size:9px;font-weight:700;color:#777;text-align:center;letter-spacing:0.5px">CANT.</span>
            <input type="number" inputmode="decimal" class="producto-num-input" style="width:100%;text-align:center"
              placeholder="1" value="${p.cantidad}" min="0" step="any" ${bloqueada ? 'disabled' : ''}
              oninput="actualizarProducto(${idx}, 'cantidad', this.value)" />
          </div>
          <div style="display:flex;flex-direction:column;gap:2px;width:96px">
            <span style="font-size:9px;font-weight:700;color:#777;text-align:right;letter-spacing:0.5px">P. UNIT. ($)</span>
            <input type="number" inputmode="decimal" class="producto-num-input" style="width:100%;text-align:right"
              placeholder="0.00" value="${p.precioUnitario}" min="0" step="any" ${bloqueada ? 'disabled' : ''}
              oninput="actualizarProducto(${idx}, 'precioUnitario', this.value)" />
          </div>
          <div style="flex:1;display:flex;flex-direction:column;gap:2px;text-align:right">
            <span style="font-size:9px;font-weight:700;color:#777;letter-spacing:0.5px">IMPORTE</span>
            <div class="producto-importe" id="imp_${idx}" style="padding:7px 0">${formatoMoneda(imp)}</div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function mostrarSugerenciasProducto(idx, texto) {
  const box = document.getElementById(`sug_${idx}`);
  if (!box) return;
  const q = (texto || '').trim().toLowerCase();
  if (!q) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }

  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const matches = catalogo.filter(c =>
    (c.nombre || '').toLowerCase().includes(q) ||
    (c.codigo || '').toLowerCase().includes(q)
  ).slice(0, 5);

  if (!matches.length) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }

  box.innerHTML = matches.map(c => `
    <button type="button" class="sugerencia-chip" onclick="seleccionarSugerenciaProducto(${idx}, '${c.id}')">
      <span><strong>${escaparHTML(c.nombre)}</strong> <small style="color:#666">(Stock: ${c.stock ?? 0})</small></span>
      <strong style="color:#2B3A8F">${formatoMoneda(c.precioUnitario)}</strong>
    </button>
  `).join('');
  box.style.display = 'flex';
}

function seleccionarSugerenciaProducto(idx, catalogoId) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const prod = catalogo.find(c => c.id === catalogoId);
  if (!prod || !estado.productos[idx]) return;

  estado.productos[idx].codigo = prod.codigo || '';
  estado.productos[idx].nombre = prod.nombre || '';
  estado.productos[idx].precioUnitario = prod.precioUnitario ?? 0;
  if (!(parseFloat(estado.productos[idx].cantidad) > 0)) {
    estado.productos[idx].cantidad = 1;
  }

  renderProductos();
  recalcularTotales();
  guardarBorrador();
}

function actualizarProducto(idx, campo, valor) {
  if (!estado.productos[idx]) return;
  estado.productos[idx][campo] = valor;
  if (campo === 'nombre') {
    mostrarSugerenciasProducto(idx, valor);
  } else if (campo === 'cantidad' || campo === 'precioUnitario') {
    const cant = parseFloat(estado.productos[idx].cantidad) || 0;
    const pu = parseFloat(estado.productos[idx].precioUnitario) || 0;
    const impEl = document.getElementById(`imp_${idx}`);
    if (impEl) impEl.textContent = formatoMoneda(cant * pu);
    recalcularTotales();
  }
  guardarBorrador();
}

function eliminarProducto(idx) {
  if (estado.productos.length <= 1) {
    estado.productos[0] = { id: generarId(), codigo: '', nombre: '', cantidad: 1, precioUnitario: '' };
  } else {
    estado.productos.splice(idx, 1);
  }
  renderProductos();
  recalcularTotales();
  guardarBorrador();
}

function agregarProductoANota(item) {
  if (estado.cobrada || estado.cancelada) {
    mostrarToast('🔒 Nota bloqueada. Abre una nueva nota.');
    return;
  }
  const idxVacia = estado.productos.findIndex(p => !p.nombre.trim() && !(parseFloat(p.precioUnitario) > 0));
  const nuevo = {
    id: generarId(),
    codigo: item.codigo || '',
    nombre: item.nombre || '',
    cantidad: 1,
    precioUnitario: item.precioUnitario || 0,
  };

  const idxExistente = estado.productos.findIndex(
    p => p.nombre.trim().toLowerCase() === nuevo.nombre.trim().toLowerCase() &&
         parseFloat(p.precioUnitario) === parseFloat(nuevo.precioUnitario)
  );

  if (idxExistente >= 0) {
    estado.productos[idxExistente].cantidad = (parseFloat(estado.productos[idxExistente].cantidad) || 0) + 1;
  } else if (idxVacia >= 0) {
    estado.productos[idxVacia] = nuevo;
  } else {
    estado.productos.push(nuevo);
  }

  renderProductos();
  recalcularTotales();
  guardarBorrador();
}

/* ─── CÁLCULO DE TOTALES ─── */
function obtenerTotalesNota(notaObj = null) {
  const prods = notaObj ? (notaObj.productos || []) : estado.productos;
  const ivaAct = notaObj ? !!notaObj.ivaActivo : estado.ivaActivo;
  const antRaw = notaObj ? notaObj.anticipo : document.getElementById('anticipoInput').value;

  const subtotal = prods.reduce((acc, p) => {
    const c = parseFloat(p.cantidad) || 0;
    const pu = parseFloat(p.precioUnitario) || 0;
    return acc + (c * pu);
  }, 0);

  const iva = ivaAct ? subtotal * 0.16 : 0;
  const total = subtotal + iva;
  const anticipo = Math.max(0, parseFloat(antRaw) || 0);
  const saldo = Math.max(0, total - anticipo);

  return { subtotal, iva, total, anticipo, saldo };
}

function recalcularTotales() {
  const { subtotal, iva, total, anticipo, saldo } = obtenerTotalesNota();

  document.getElementById('totalSubtotal').textContent = formatoMoneda(subtotal);
  document.getElementById('totalIva').textContent = formatoMoneda(iva);
  document.getElementById('totalFinal').textContent = formatoMoneda(total);
  document.getElementById('cobrarSubtext').textContent = `Total a cobrar: ${formatoMoneda(total)}`;

  const saldoRow = document.getElementById('saldoRow');
  if (anticipo > 0 && total > 0) {
    saldoRow.style.display = 'flex';
    document.getElementById('saldoLabel').textContent = saldo <= 0.009 ? 'LIQUIDADO (CAMBIO: ' + formatoMoneda(Math.max(0, anticipo - total)) + ')' : 'SALDO PENDIENTE';
    document.getElementById('saldoValue').textContent = formatoMoneda(saldo);
    document.getElementById('saldoValue').style.color = saldo <= 0.009 ? '#27ae60' : '#e67e22';
  } else {
    saldoRow.style.display = 'none';
  }
}

/* ─── SERIALIZAR Y GUARDAR NOTA / COTIZACIÓN ─── */
function construirObjetoNota(cobradaFlag, cotizacionFlag = false) {
  const prodsValidos = estado.productos.filter(p => p.nombre.trim() !== '' || (parseFloat(p.precioUnitario) > 0));
  return {
    id: estado.notaId,
    numero: estado.numero,
    esCotizacion: cotizacionFlag,
    cliente: {
      nombre: document.getElementById('clienteNombre').value.trim(),
      telefono: document.getElementById('clienteTelefono').value.trim(),
      vendedor: document.getElementById('clienteVendedor').value.trim(),
      direccion: document.getElementById('clienteDireccion').value.trim(),
      email: document.getElementById('clienteEmail').value.trim(),
      fecha: document.getElementById('clienteFecha').value || hoyISO(),
    },
    productos: prodsValidos,
    ivaActivo: estado.ivaActivo,
    datosFactura: {
      rfc: document.getElementById('fiscalRFC').value.trim().toUpperCase(),
      cp: document.getElementById('fiscalCP').value.trim(),
      regimen: document.getElementById('fiscalRegimen').value.trim(),
    },
    facturada: estado.facturada,
    metodoPago: estado.metodoPago,
    anticipo: document.getElementById('anticipoInput').value.trim(),
    abonos: estado.abonos || [],
    observaciones: document.getElementById('observaciones').value.trim(),
    cobrada: cotizacionFlag ? false : cobradaFlag,
    cancelada: cotizacionFlag ? false : estado.cancelada,
    fechaCobro: (!cotizacionFlag && cobradaFlag) ? hoyISO() : '',
    actualizadoEn: new Date().toISOString(),
  };
}

function guardarBorrador() {
  if (estado.cobrada || estado.cancelada) return;
  const nota = construirObjetoNota(false, estado.esCotizacion);
  guardarStorage(KEYS.BORRADOR, nota);
}

function descontarInventarioPorNota(productosNota) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  let huboCambios = false;

  productosNota.forEach(item => {
    const cantVendida = parseFloat(item.cantidad) || 0;
    if (cantVendida <= 0) return;
    const idx = catalogo.findIndex(c =>
      (item.codigo && c.codigo && c.codigo === item.codigo) ||
      (c.nombre.trim().toLowerCase() === item.nombre.trim().toLowerCase())
    );
    if (idx >= 0) {
      catalogo[idx].stock = Math.max(0, (parseFloat(catalogo[idx].stock) || 0) - cantVendida);
      catalogo[idx].vecesUsado = (catalogo[idx].vecesUsado || 0) + 1;
      huboCambios = true;
    }
  });

  if (huboCambios) guardarStorage(KEYS.CATALOGO, catalogo);
}

function devolverInventarioPorNota(productosNota) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  let huboCambios = false;

  (productosNota || []).forEach(item => {
    const cantDevuelta = parseFloat(item.cantidad) || 0;
    if (cantDevuelta <= 0) return;
    const idx = catalogo.findIndex(c =>
      (item.codigo && c.codigo && c.codigo === item.codigo) ||
      (c.nombre.trim().toLowerCase() === item.nombre.trim().toLowerCase())
    );
    if (idx >= 0) {
      catalogo[idx].stock = (parseFloat(catalogo[idx].stock) || 0) + cantDevuelta;
      huboCambios = true;
    }
  });

  if (huboCambios) guardarStorage(KEYS.CATALOGO, catalogo);
}

function guardarClienteSiAplica(cliente) {
  if (!cliente || !cliente.nombre) return;
  const clientes = leerStorage(KEYS.CLIENTES, []);
  const idx = clientes.findIndex(c => c.nombre.trim().toLowerCase() === cliente.nombre.trim().toLowerCase());
  const registro = {
    nombre: cliente.nombre,
    telefono: cliente.telefono || (idx >= 0 ? clientes[idx].telefono : ''),
    direccion: cliente.direccion || (idx >= 0 ? clientes[idx].direccion : ''),
    email: cliente.email || (idx >= 0 ? clientes[idx].email : ''),
  };
  if (idx >= 0) clientes[idx] = registro;
  else clientes.unshift(registro);
  guardarStorage(KEYS.CLIENTES, clientes);
}

function guardarCotizacion() {
  const cot = construirObjetoNota(false, true);
  if (!cot.productos.length) {
    mostrarToast('⚠️ Agrega al menos un producto o servicio');
    return;
  }

  const cots = leerStorage(KEYS.COTIZACIONES, []);
  const idx = cots.findIndex(c => c.id === cot.id);
  if (idx >= 0) {
    cots[idx] = cot;
  } else {
    cot.numero = siguienteFolioCotizacion();
    cots.unshift(cot);
  }

  guardarStorage(KEYS.COTIZACIONES, cots);
  guardarClienteSiAplica(cot.cliente);
  NotaDB.remove(KEYS.BORRADOR);
  actualizarBadgesPendientes();
  mostrarToast(`📄 Cotización COT-${formatoFolio(cot.numero)} guardada (sin descontar stock)`);
  accionNuevaNota(true);
}

function convertirCotizacionANota(cotId) {
  const cots = leerStorage(KEYS.COTIZACIONES, []);
  const cot = cots.find(c => c.id === cotId);
  if (!cot) return;

  const notaConvertida = {
    ...cot,
    id: generarId(),
    numero: siguienteFolioDisponible(),
    esCotizacion: false,
    cobrada: false,
    cancelada: false,
    abonos: [],
    cliente: {
      ...(cot.cliente || {}),
      fecha: hoyISO(),
    },
  };

  const restantes = cots.filter(c => c.id !== cotId);
  guardarStorage(KEYS.COTIZACIONES, restantes);

  cerrarVista('historial');
  cargarNotaEnEditor(notaConvertida);
  guardarBorrador();
  actualizarBadgesPendientes();
  mostrarToast(`✅ Convertida a Nota #${formatoFolio(notaConvertida.numero)}. Revisa y cobra o guarda.`);
}

function eliminarCotizacion(cotId) {
  if (!confirm('¿Eliminar esta cotización?')) return;
  const cots = leerStorage(KEYS.COTIZACIONES, []).filter(c => c.id !== cotId);
  guardarStorage(KEYS.COTIZACIONES, cots);
  actualizarBadgesPendientes();
  renderHistorialLista();
  mostrarToast('🗑️ Cotización eliminada');
}

function guardarNotaEnHistorial(cobradaFlag) {
  const nota = construirObjetoNota(cobradaFlag, false);
  if (!nota.productos.length) {
    mostrarToast('⚠️ Agrega al menos un producto o servicio');
    return null;
  }

  if (estado.esCotizacion) {
    nota.id = generarId();
    nota.numero = siguienteFolioDisponible();
    const cots = leerStorage(KEYS.COTIZACIONES, []).filter(c => c.id !== estado.notaId);
    guardarStorage(KEYS.COTIZACIONES, cots);
  }

  const { total, anticipo, saldo } = obtenerTotalesNota(nota);

  if (cobradaFlag) {
    if (anticipo > 0 && saldo > 0.009) {
      nota.cobrada = false;
      nota.fechaCobro = '';
      if (!nota.abonos || nota.abonos.length === 0) {
        nota.abonos = [{
          fecha: nota.cliente?.fecha || hoyISO(),
          monto: anticipo,
          metodo: nota.metodoPago || 'efectivo',
        }];
      }
    } else {
      nota.cobrada = true;
      nota.fechaCobro = hoyISO();
      nota.anticipo = total.toFixed(2);
      if (!nota.abonos || nota.abonos.length === 0) {
        nota.abonos = [{
          fecha: nota.cliente?.fecha || hoyISO(),
          monto: total,
          metodo: nota.metodoPago || 'efectivo',
        }];
      }
    }
  } else {
    nota.cobrada = false;
    nota.fechaCobro = '';
    if (anticipo > 0 && (!nota.abonos || nota.abonos.length === 0)) {
      nota.abonos = [{
        fecha: nota.cliente?.fecha || hoyISO(),
        monto: anticipo,
        metodo: nota.metodoPago || 'efectivo',
      }];
    }
  }

  const historial = leerStorage(KEYS.NOTAS, []);
  const idx = historial.findIndex(n => n.id === nota.id);
  const yaExistia = idx >= 0;

  if (yaExistia) {
    if (!historial[idx].stockDescontado && (nota.cobrada || anticipo > 0)) {
      descontarInventarioPorNota(nota.productos);
      nota.stockDescontado = true;
    } else {
      nota.stockDescontado = !!historial[idx].stockDescontado;
    }
    historial[idx] = nota;
  } else {
    descontarInventarioPorNota(nota.productos);
    nota.stockDescontado = true;
    historial.unshift(nota);
  }

  guardarStorage(KEYS.NOTAS, historial);
  guardarClienteSiAplica(nota.cliente);
  NotaDB.remove(KEYS.BORRADOR);
  actualizarBadgesPendientes();
  return nota;
}

/* ─── ABONOS PARCIALES Y CANCELACIÓN CON DEVOLUCIÓN ─── */
function registrarAbonoNota(notaId) {
  const historial = leerStorage(KEYS.NOTAS, []);
  const idx = historial.findIndex(n => n.id === notaId);
  if (idx < 0) return;

  const nota = historial[idx];
  if (nota.cancelada) {
    mostrarToast('⚠️ No se puede abonar una nota cancelada');
    return;
  }

  const { total, anticipo, saldo } = obtenerTotalesNota(nota);
  if (saldo <= 0.009) {
    mostrarToast('✓ Esta nota ya está liquidada');
    return;
  }

  const entrada = prompt(
    `Nota #${formatoFolio(nota.numero)} (${nota.cliente?.nombre || 'Cliente general'})\n` +
    `Total: ${formatoMoneda(total)} | Abonado: ${formatoMoneda(anticipo)}\n` +
    `Saldo pendiente: ${formatoMoneda(saldo)}\n\n` +
    `Ingresa el monto del abono ($):`,
    saldo.toFixed(2)
  );

  if (entrada === null) return;
  const montoAbono = parseFloat(entrada.replace(',', '.'));
  if (isNaN(montoAbono) || montoAbono <= 0) {
    mostrarToast('⚠️ Ingresa un monto válido mayor a $0');
    return;
  }

  const nuevoAnticipo = anticipo + montoAbono;
  const nuevoSaldo = Math.max(0, total - nuevoAnticipo);

  if (!Array.isArray(nota.abonos)) nota.abonos = [];
  nota.abonos.push({
    fecha: hoyISO(),
    monto: montoAbono,
    metodo: nota.metodoPago || 'efectivo',
  });

  nota.anticipo = nuevoAnticipo.toFixed(2);
  if (nuevoSaldo <= 0.009) {
    nota.cobrada = true;
    nota.fechaCobro = hoyISO();
  }
  nota.actualizadoEn = new Date().toISOString();

  historial[idx] = nota;
  guardarStorage(KEYS.NOTAS, historial);

  if (estado.notaId === nota.id) {
    cargarNotaEnEditor(nota);
  }

  actualizarBadgesPendientes();
  renderHistorialLista();

  if (nota.cobrada) {
    mostrarToast(`✅ Nota #${formatoFolio(nota.numero)} liquidada y marcada como COBRADA`);
  } else {
    mostrarToast(`💵 Abono registrado. Saldo restante: ${formatoMoneda(nuevoSaldo)}`);
  }
}

function cancelarNotaConDevolucion(notaId) {
  const historial = leerStorage(KEYS.NOTAS, []);
  const idx = historial.findIndex(n => n.id === notaId);
  if (idx < 0) return;

  const nota = historial[idx];
  if (nota.cancelada) {
    mostrarToast('Esta nota ya está cancelada');
    return;
  }

  const ok = confirm(
    `¿Cancelar la Nota #${formatoFolio(nota.numero)}?\n\n` +
    `• Se devolverán al inventario todas las piezas de esta nota.\n` +
    `• La nota quedará marcada como CANCELADA y no sumará en ventas.`
  );
  if (!ok) return;

  if (nota.stockDescontado !== false) {
    devolverInventarioPorNota(nota.productos);
  }

  nota.cancelada = true;
  nota.cobrada = false;
  nota.actualizadoEn = new Date().toISOString();
  historial[idx] = nota;
  guardarStorage(KEYS.NOTAS, historial);

  if (estado.notaId === nota.id) {
    cargarNotaEnEditor(nota);
  }

  actualizarBadgesPendientes();
  renderHistorialLista();
  mostrarToast(`❌ Nota #${formatoFolio(nota.numero)} cancelada y stock devuelto`);
}

/* ─── IMPRESIÓN DE TICKET 58MM (IMAGEN PNG 384PX PARA iPHONE + EXPRESS THERMAL PRINT) ─── */
function generarCanvasTicket58mm(nota) {
  const cfg = leerStorage(KEYS.CONFIG, { nombre: 'MI NEGOCIO', mensaje: 'Gracias por su compra.', logoUrl: '' });
  const { subtotal, iva, total, anticipo, saldo } = obtenerTotalesNota(nota);
  const esCot = !!nota.esCotizacion;

  const ancho = 384; // Ancho estándar 58mm (203 DPI)
  const pad = 16;
  const anchoUtil = ancho - pad * 2;

  function envolverTexto(ctx, texto, maxW) {
    const palabras = String(texto || '').split(' ');
    const lineas = [];
    let actual = '';
    palabras.forEach(p => {
      const prueba = actual ? actual + ' ' + p : p;
      if (ctx.measureText(prueba).width <= maxW) {
        actual = prueba;
      } else {
        if (actual) lineas.push(actual);
        actual = p;
      }
    });
    if (actual) lineas.push(actual);
    return lineas.length ? lineas : [''];
  }

  // Calcular altura exacta antes de dibujar
  const tempCanvas = document.createElement('canvas');
  const tctx = tempCanvas.getContext('2d');
  tctx.font = '14px "Courier New", monospace';

  let alturaEstimada = 240;
  (nota.productos || []).forEach(p => {
    const lineasNombre = envolverTexto(tctx, p.nombre || 'Producto', anchoUtil);
    alturaEstimada += (lineasNombre.length * 18) + 24;
  });
  if (!esCot && nota.abonos && nota.abonos.length > 1) {
    alturaEstimada += 24 + (nota.abonos.length * 16);
  }
  if (nota.observaciones) {
    alturaEstimada += 24 + envolverTexto(tctx, 'Obs: ' + nota.observaciones, anchoUtil).length * 16;
  }
  alturaEstimada += 100;

  const canvas = document.createElement('canvas');
  canvas.width = ancho;
  canvas.height = Math.max(360, alturaEstimada);
  const ctx = canvas.getContext('2d');

  // Fondo blanco puro para impresión térmica nítida
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'top';

  let y = 18;

  const dibujarLineaPunteada = () => {
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad, y + 4);
    ctx.lineTo(ancho - pad, y + 4);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    y += 14;
  };

  const dibujarFilaPar = (izq, der, negrita = false, size = 14) => {
    ctx.font = `${negrita ? 'bold ' : ''}${size}px "Courier New", monospace`;
    ctx.textAlign = 'left';
    ctx.fillText(izq, pad, y);
    ctx.textAlign = 'right';
    ctx.fillText(der, ancho - pad, y);
    y += size + 6;
  };

  // Encabezado
  ctx.textAlign = 'center';
  ctx.font = 'bold 18px "Courier New", monospace';
  envolverTexto(ctx, (cfg.nombre || (esCot ? 'COTIZACION' : 'NOTA DE REMISION')).toUpperCase(), anchoUtil).forEach(l => {
    ctx.fillText(l, ancho / 2, y);
    y += 22;
  });

  ctx.font = 'bold 14px "Courier New", monospace';
  ctx.fillText(`${esCot ? 'COTIZACION: COT-' : 'FOLIO: #'}${formatoFolio(nota.numero)}`, ancho / 2, y);
  y += 18;

  ctx.font = '13px "Courier New", monospace';
  ctx.fillText(`Fecha: ${nota.cliente?.fecha || hoyISO()}`, ancho / 2, y);
  y += 18;

  dibujarLineaPunteada();

  // Datos del cliente
  ctx.textAlign = 'left';
  ctx.font = '13px "Courier New", monospace';
  envolverTexto(ctx, `Cliente: ${nota.cliente?.nombre || 'Publico en general'}`, anchoUtil).forEach(l => {
    ctx.fillText(l, pad, y);
    y += 17;
  });
  if (nota.cliente?.telefono) {
    ctx.fillText(`Tel: ${nota.cliente.telefono}`, pad, y);
    y += 17;
  }
  if (nota.cliente?.vendedor) {
    ctx.fillText(`Atendio: ${nota.cliente.vendedor}`, pad, y);
    y += 17;
  }
  if (!esCot) {
    ctx.fillText(`Pago: ${nombreMetodoPago(nota.metodoPago)}`, pad, y);
    y += 17;
  }

  dibujarLineaPunteada();

  // Productos
  (nota.productos || []).forEach(p => {
    const c = parseFloat(p.cantidad) || 0;
    const pu = parseFloat(p.precioUnitario) || 0;
    ctx.textAlign = 'left';
    ctx.font = 'bold 14px "Courier New", monospace';
    envolverTexto(ctx, p.nombre || 'Articulo', anchoUtil).forEach(l => {
      ctx.fillText(l, pad, y);
      y += 17;
    });
    dibujarFilaPar(`${c} x ${formatoMoneda(pu)}`, formatoMoneda(c * pu), false, 13);
    y += 2;
  });

  dibujarLineaPunteada();

  // Totales
  dibujarFilaPar('Subtotal:', formatoMoneda(subtotal), false, 14);
  if (nota.ivaActivo) {
    dibujarFilaPar('I.V.A. (16%):', formatoMoneda(iva), false, 14);
  }
  y += 2;
  dibujarFilaPar('TOTAL:', formatoMoneda(total), true, 17);

  if (!esCot && anticipo > 0 && saldo > 0.009) {
    dibujarFilaPar('Abonado:', formatoMoneda(anticipo), false, 14);
    dibujarFilaPar('SALDO PEND.:', formatoMoneda(saldo), true, 15);
  }

  if (!esCot && nota.abonos && nota.abonos.length > 1) {
    dibujarLineaPunteada();
    ctx.textAlign = 'left';
    ctx.font = 'bold 12px "Courier New", monospace';
    ctx.fillText('Historial de abonos:', pad, y);
    y += 16;
    ctx.font = '12px "Courier New", monospace';
    nota.abonos.forEach(a => {
      ctx.fillText(`• ${a.fecha}: ${formatoMoneda(a.monto)}`, pad, y);
      y += 15;
    });
  }

  if (nota.observaciones) {
    dibujarLineaPunteada();
    ctx.textAlign = 'left';
    ctx.font = '12px "Courier New", monospace';
    envolverTexto(ctx, `Obs: ${nota.observaciones}`, anchoUtil).forEach(l => {
      ctx.fillText(l, pad, y);
      y += 16;
    });
  }

  dibujarLineaPunteada();

  // Pie de ticket
  ctx.textAlign = 'center';
  ctx.font = '13px "Courier New", monospace';
  envolverTexto(ctx, cfg.mensaje || 'Gracias por su compra.', anchoUtil).forEach(l => {
    ctx.fillText(l, ancho / 2, y);
    y += 17;
  });

  y += 4;
  ctx.font = 'bold 14px "Courier New", monospace';
  const selloEstado = esCot
    ? '*** COTIZACION ***'
    : (nota.cancelada ? '*** CANCELADA ***' : (nota.cobrada ? '*** PAGADO ***' : '*** POR COBRAR ***'));
  ctx.fillText(selloEstado, ancho / 2, y);
  y += 28;

  // Recortar a la altura real usada
  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = ancho;
  finalCanvas.height = y;
  finalCanvas.getContext('2d').drawImage(canvas, 0, 0, ancho, y, 0, 0, ancho, y);
  return finalCanvas;
}

/* ─── VISOR MODAL + COMPARTIR IMAGEN PURA PARA iPHONE (EXPRESS THERMAL PRINT) ─── */
function abrirVisorTicket58mm(blob, nombreArchivo, nota) {
  let modal = document.getElementById('modalVisorTicket58mm');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modalVisorTicket58mm';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;';
    modal.innerHTML = `
      <div style="background:#fff;border-radius:14px;width:100%;max-width:360px;max-height:92vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 12px 36px rgba(0,0,0,0.35);">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:#2B3A8F;color:#fff;font-weight:700;font-size:14px;">
          <span id="visorTicketTitulo">Ticket 58mm</span>
          <button type="button" id="btnCerrarVisorTicket" style="background:none;border:none;color:#fff;font-size:20px;cursor:pointer;line-height:1;">✕</button>
        </div>
        <div style="flex:1;overflow-y:auto;padding:14px;background:#f4f6fa;display:flex;justify-content:center;">
          <img id="visorTicketImg" alt="Ticket 58mm" style="width:100%;max-width:300px;height:auto;border-radius:6px;box-shadow:0 2px 10px rgba(0,0,0,0.12);background:#fff;" />
        </div>
        <div style="padding:12px 14px;display:flex;flex-direction:column;gap:8px;border-top:1px solid #e0e3ec;background:#fff;">
          <button type="button" id="btnCompartirVisorTicket" style="width:100%;padding:12px;border:none;border-radius:10px;background:#2B3A8F;color:#fff;font-weight:700;font-size:14px;cursor:pointer;">
            📤 Compartir / Express Thermal Print
          </button>
          <div style="display:flex;gap:8px;">
            <button type="button" id="btnDescargarVisorTicket" style="flex:1;padding:10px;border:1px solid #2B3A8F;border-radius:10px;background:#fff;color:#2B3A8F;font-weight:700;font-size:13px;cursor:pointer;">
              💾 Guardar PNG
            </button>
            <button type="button" id="btnListoVisorTicket" style="flex:1;padding:10px;border:1px solid #ccc;border-radius:10px;background:#f4f6fa;color:#333;font-weight:700;font-size:13px;cursor:pointer;">
              Listo
            </button>
          </div>
          <div style="font-size:11px;color:#666;text-align:center;">
            Tip: También puedes mantener presionada la imagen → Guardar en Fotos.
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }

  const imgEl = document.getElementById('visorTicketImg');
  const tituloEl = document.getElementById('visorTicketTitulo');
  const url = URL.createObjectURL(blob);
  const file = new File([blob], nombreArchivo, { type: 'image/png' });

  tituloEl.textContent = `${nota.esCotizacion ? 'Cotización COT-' : 'Ticket #'}${formatoFolio(nota.numero)}`;
  imgEl.src = url;
  modal.style.display = 'flex';

  const cerrarModal = () => {
    modal.style.display = 'none';
    URL.revokeObjectURL(url);
  };

  document.getElementById('btnCerrarVisorTicket').onclick = cerrarModal;
  document.getElementById('btnListoVisorTicket').onclick = cerrarModal;

  document.getElementById('btnCompartirVisorTicket').onclick = async () => {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        // IMPORTANTE: solo enviar files (sin title ni text) para que iOS muestre Express Thermal Print
        await navigator.share({ files: [file] });
      } catch (err) {
        if (err && err.name !== 'AbortError') {
          mostrarToast('⚠️ No se pudo abrir el menú compartir');
        }
      }
    } else {
      mostrarToast('ℹ️ Tu navegador no soporta compartir archivos, usa Guardar PNG');
    }
  };

  document.getElementById('btnDescargarVisorTicket').onclick = () => {
    const a = document.createElement('a');
    a.href = url;
    a.download = nombreArchivo;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    mostrarToast('🖼️ Ticket descargado en PNG');
  };
}

function imprimirTicket58mm(nota) {
  const canvas = generarCanvasTicket58mm(nota);
  const nombreArchivo = `${nota.esCotizacion ? 'Cotizacion_COT-' : 'Ticket_'}${formatoFolio(nota.numero)}.png`;

  canvas.toBlob((blob) => {
    if (!blob) {
      mostrarToast('⚠️ No se pudo generar la imagen del ticket');
      return;
    }
    abrirVisorTicket58mm(blob, nombreArchivo, nota);
  }, 'image/png');
}

/* ─── COMPARTIR POR WHATSAPP (DESGLOSE MEJORADO) ─── */
function compartirPorWhatsApp(notaPersonalizada = null) {
  const nota = notaPersonalizada || construirObjetoNota(estado.cobrada, estado.esCotizacion);
  if (!nota.productos || !nota.productos.length) {
    mostrarToast('⚠️ Agrega productos antes de compartir');
    return;
  }

  const cfg = leerStorage(KEYS.CONFIG, { nombre: 'Nota de Remisión', mensaje: 'Gracias por su compra.' });
  const { subtotal, iva, total, anticipo, saldo } = obtenerTotalesNota(nota);
  const esCot = !!nota.esCotizacion;

  const lineasProds = nota.productos.map(p => {
    const c = parseFloat(p.cantidad) || 0;
    const pu = parseFloat(p.precioUnitario) || 0;
    const imp = c * pu;
    const nombreLimpio = (p.nombre || 'Producto').trim();
    return `• *${nombreLimpio}*\n   ${c} x ${formatoMoneda(pu)} = *${formatoMoneda(imp)}*`;
  }).join('\n');

  let texto = `━━━━━━━━━━━━━━━━\n`;
  texto += `*${(cfg.nombre || (esCot ? 'COTIZACIÓN' : 'NOTA DE REMISIÓN')).toUpperCase()}*\n`;
  texto += esCot
    ? `📄 *COTIZACIÓN: COT-${formatoFolio(nota.numero)}*\n`
    : `🧾 *NOTA: #${formatoFolio(nota.numero)}*\n`;
  texto += `📅 Fecha: ${nota.cliente?.fecha || hoyISO()}\n`;
  if (nota.cliente?.nombre) texto += `👤 Cliente: ${nota.cliente.nombre}\n`;
  texto += `━━━━━━━━━━━━━━━━\n`;
  texto += `*DESGLOSE DE COMPRA:*\n\n`;
  texto += `${lineasProds}\n\n`;
  texto += `━━━━━━━━━━━━━━━━\n`;

  if (nota.ivaActivo) {
    texto += `Subtotal: ${formatoMoneda(subtotal)}\n`;
    texto += `I.V.A. (16%): ${formatoMoneda(iva)}\n`;
  }
  texto += `*TOTAL: ${formatoMoneda(total)}*\n`;

  if (!esCot) {
    texto += `💳 Pago: ${nombreMetodoPago(nota.metodoPago)}\n`;
    if (anticipo > 0) {
      texto += `💵 Abonado: ${formatoMoneda(anticipo)}\n`;
      texto += `*⚠️ Saldo pendiente: ${formatoMoneda(saldo)}*\n`;
    }
    const estadoTxt = nota.cancelada ? '❌ CANCELADA' : (nota.cobrada ? '✅ COBRADA' : '🕒 POR COBRAR');
    texto += `Estado: ${estadoTxt}\n`;
  } else {
    texto += `_Precios sujetos a disponibilidad._\n`;
  }

  if (nota.observaciones) texto += `\n📝 Obs: ${nota.observaciones}\n`;
  if (cfg.mensaje) texto += `\n_${cfg.mensaje}_`;

  const telLimpio = (nota.cliente?.telefono || '').replace(/\D/g, '');
  const prefijo = telLimpio.length === 10 ? `52${telLimpio}` : telLimpio;
  const url = `https://wa.me/${prefijo}?text=${encodeURIComponent(texto)}`;
  window.open(url, '_blank');
}

/* ─── EVENTOS PRINCIPALES ─── */
function inicializarEventos() {
  document.getElementById('btnMenu').addEventListener('click', () => {
    actualizarBadgesPendientes();
    document.getElementById('overlayMenu').style.display = 'flex';
  });

  document.getElementById('btnNuevaNota2').addEventListener('click', () => accionNuevaNota());

  document.getElementById('btnAgregarFila').addEventListener('click', () => {
    estado.productos.push({ id: generarId(), codigo: '', nombre: '', cantidad: 1, precioUnitario: '' });
    renderProductos();
    guardarBorrador();
  });

  const inputCod = document.getElementById('inputCodigoRapido');
  const btnCod = document.getElementById('btnAgregarPorCodigo');
  if (inputCod) {
    inputCod.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        procesarCodigoRapido();
      }
    });
  }
  if (btnCod) {
    btnCod.addEventListener('click', procesarCodigoRapido);
  }

  document.getElementById('ivaToggle').addEventListener('change', (e) => {
    estado.ivaActivo = e.target.checked;
    actualizarUIEstadoNota();
    recalcularTotales();
    guardarBorrador();
  });

  document.getElementById('facturadaToggle').addEventListener('change', (e) => {
    estado.facturada = e.target.checked;
    document.getElementById('facturadaCheck').textContent = estado.facturada ? '✓' : '○';
    guardarBorrador();
  });

  document.getElementById('btnEfectivo').addEventListener('click', () => {
    if (estado.cobrada || estado.cancelada) return;
    estado.metodoPago = 'efectivo';
    actualizarUIEstadoNota();
    guardarBorrador();
  });

  document.getElementById('btnTransferencia').addEventListener('click', () => {
    if (estado.cobrada || estado.cancelada) return;
    estado.metodoPago = 'transferencia';
    actualizarUIEstadoNota();
    guardarBorrador();
  });

  const btnTarjeta = document.getElementById('btnTarjeta');
  if (btnTarjeta) {
    btnTarjeta.addEventListener('click', () => {
      if (estado.cobrada || estado.cancelada) return;
      estado.metodoPago = 'tarjeta';
      actualizarUIEstadoNota();
      guardarBorrador();
    });
  }

  document.getElementById('anticipoInput').addEventListener('input', () => {
    recalcularTotales();
    guardarBorrador();
  });

  ['clienteNombre', 'clienteTelefono', 'clienteVendedor', 'clienteDireccion', 'clienteEmail', 'clienteFecha', 'fiscalRFC', 'fiscalCP', 'fiscalRegimen', 'observaciones'].forEach(id => {
    document.getElementById(id).addEventListener('input', guardarBorrador);
  });

  document.getElementById('clienteNombre').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    const box = document.getElementById('autocompleteContainer');
    if (!q) { box.style.display = 'none'; return; }
    const clientes = leerStorage(KEYS.CLIENTES, []);
    const matches = clientes.filter(c => c.nombre.toLowerCase().includes(q)).slice(0, 5);
    if (!matches.length) { box.style.display = 'none'; return; }

    box.innerHTML = matches.map((c, i) => `
      <div class="autocomplete-item" onclick="seleccionarClienteAuto(${i}, '${escaparHTML(q)}')">
        <strong>${escaparHTML(c.nombre)}</strong>
        ${c.telefono ? `<span style="font-size:11px;color:#666"> · ${escaparHTML(c.telefono)}</span>` : ''}
      </div>
    `).join('');
    box.style.display = 'block';
  });

  document.getElementById('btnGuardarCotizacion').addEventListener('click', guardarCotizacion);

  document.getElementById('btnGuardarPendiente').addEventListener('click', () => {
    const nota = guardarNotaEnHistorial(false);
    if (!nota) return;
    mostrarToast(`🕒 Nota #${formatoFolio(nota.numero)} guardada como Por Cobrar`);
    accionNuevaNota(true);
  });

  document.getElementById('btnCobrar').addEventListener('click', () => {
    if (estado.cobrada || estado.cancelada) {
      imprimirTicket58mm(construirObjetoNota(estado.cobrada, estado.esCotizacion));
      return;
    }
    const nota = guardarNotaEnHistorial(true);
    if (!nota) return;

    const { saldo } = obtenerTotalesNota(nota);
    if (nota.cobrada) {
      mostrarToast(`✅ Nota #${formatoFolio(nota.numero)} cobrada al 100%`);
    } else {
      mostrarToast(`🕒 Anticipo registrado · Saldo ${formatoMoneda(saldo)} enviado a Por Cobrar`);
    }

    imprimirTicket58mm(nota);
    accionNuevaNota(true);
  });

  document.getElementById('btnWhatsapp').addEventListener('click', () => compartirPorWhatsApp());

  document.getElementById('btnCatalogo').addEventListener('click', abrirModalCatalogo);
  document.getElementById('btnCerrarCatalogo').addEventListener('click', () => {
    document.getElementById('overlayCatalogo').style.display = 'none';
  });
  document.getElementById('btnCatalogoAgregar').addEventListener('click', agregarRapidoCatalogo);
  document.getElementById('catalogoBusqueda').addEventListener('input', renderListaCatalogoModal);

  document.getElementById('btnEscanear').addEventListener('click', abrirEscaner);
  document.getElementById('btnCerrarEscaner').addEventListener('click', cerrarEscaner);
  document.getElementById('btnListoEscaner').addEventListener('click', cerrarEscaner);
  document.getElementById('btnConfirmarAgregarScan').addEventListener('click', confirmarProductoEscaneado);
  document.getElementById('btnIgnorarScan').addEventListener('click', () => {
    estado.codigoPendienteConfirm = null;
    document.getElementById('escanerConfirmCard').style.display = 'none';
    document.getElementById('escanerEstado').textContent = 'Apunta al siguiente código...';
  });

  document.getElementById('btnCerrarEtiqueta').addEventListener('click', () => {
    document.getElementById('overlayEtiqueta').style.display = 'none';
  });
  document.getElementById('btnImprimirEtiqueta').addEventListener('click', () => window.print());

  document.getElementById('btnGenerarCodigoInv').addEventListener('click', () => {
    const rand = Math.floor(1000 + Math.random() * 9000);
    document.getElementById('invCodigoInput').value = `PROD-${rand}`;
  });

  document.getElementById('busquedaHistorialInput').addEventListener('input', renderHistorialLista);
}

function seleccionarClienteAuto(idx, q) {
  const clientes = leerStorage(KEYS.CLIENTES, []);
  const matches = clientes.filter(c => c.nombre.toLowerCase().includes(q)).slice(0, 5);
  const c = matches[idx];
  if (!c) return;
  document.getElementById('clienteNombre').value = c.nombre || '';
  document.getElementById('clienteTelefono').value = c.telefono || '';
  document.getElementById('clienteDireccion').value = c.direccion || '';
  document.getElementById('clienteEmail').value = c.email || '';
  document.getElementById('autocompleteContainer').style.display = 'none';
  guardarBorrador();
}

/* ─── NAVEGACIÓN ENTRE VISTAS ─── */
function cerrarMenu() {
  document.getElementById('overlayMenu').style.display = 'none';
}

function mostrarVista(vista) {
  cerrarMenu();
  const vistas = ['vistaHistorial', 'vistaInventario', 'vistaGastos', 'vistaClientes', 'vistaReportes', 'vistaConfig'];
  vistas.forEach(v => {
    const el = document.getElementById(v);
    if (el) el.style.display = 'none';
  });

  if (vista === 'pendientes' || vista === 'historial' || vista === 'iva' || vista === 'cotizaciones') {
    estado.vistaActual = vista;
    const titulos = {
      pendientes: 'Notas por Cobrar',
      historial: 'Historial de Ventas',
      iva: 'Notas con I.V.A.',
      cotizaciones: 'Cotizaciones',
    };
    document.getElementById('historialTitulo').textContent = titulos[vista];
    document.getElementById('busquedaHistorialInput').value = '';
    renderHistorialLista();
    document.getElementById('vistaHistorial').style.display = 'flex';
  } else if (vista === 'inventario') {
    renderInventarioLista();
    document.getElementById('vistaInventario').style.display = 'flex';
  } else if (vista === 'gastos') {
    cancelarEdicionGasto();
    document.getElementById('gastoFecha').value = hoyISO();
    renderGastosVista();
    document.getElementById('vistaGastos').style.display = 'flex';
  } else if (vista === 'clientes') {
    cancelarEdicionCliente();
    renderClientesVista();
    document.getElementById('vistaClientes').style.display = 'flex';
  } else if (vista === 'reportes' || vista === 'finanzas') {
    if (!estado.fechaCorte) estado.fechaCorte = hoyISO();
    cambiarTabReporte(estado.tabReporteActual || 'corte');
    document.getElementById('vistaReportes').style.display = 'flex';
  } else if (vista === 'config') {
    cargarConfigEnFormulario();
    document.getElementById('vistaConfig').style.display = 'flex';
  }
}

function cerrarVista(nombre) {
  const mapa = {
    historial: 'vistaHistorial',
    inventario: 'vistaInventario',
    gastos: 'vistaGastos',
    clientes: 'vistaClientes',
    reportes: 'vistaReportes',
    finanzas: 'vistaReportes',
    config: 'vistaConfig',
  };
  if (mapa[nombre] && document.getElementById(mapa[nombre])) {
    document.getElementById(mapa[nombre]).style.display = 'none';
  }
}

function actualizarBadgesPendientes() {
  const historial = leerStorage(KEYS.NOTAS, []);
  const pendientes = historial.filter(n => !n.cobrada && !n.cancelada);
  const count = pendientes.length;

  const navWrap = document.getElementById('badgeContainer');
  const navBadge = document.getElementById('navbarBadge');
  const menuBadge = document.getElementById('menuBadge');
  const menuSub = document.getElementById('menuPendientesSub');

  if (count > 0) {
    navWrap.style.display = 'flex';
    navBadge.textContent = count;
    menuBadge.style.display = 'inline-block';
    menuBadge.textContent = count;
    const totalPorCobrar = pendientes.reduce((acc, n) => acc + obtenerTotalesNota(n).saldo, 0);
    menuSub.textContent = `${count} pendiente(s) · ${formatoMoneda(totalPorCobrar)}`;
  } else {
    navWrap.style.display = 'none';
    menuBadge.style.display = 'none';
    menuSub.textContent = 'Sin pendientes';
  }

  const cots = leerStorage(KEYS.COTIZACIONES, []);
  const cotSub = document.getElementById('menuCotizacionesSub');
  if (cotSub) {
    cotSub.textContent = cots.length > 0
      ? `${cots.length} cotización(es) guardada(s)`
      : 'Presupuestos sin descontar stock';
  }
}

/* ─── RENDER HISTORIAL / PENDIENTES / IVA / COTIZACIONES ─── */
function renderHistorialLista() {
  const cont = document.getElementById('historialLista');
  const q = (document.getElementById('busquedaHistorialInput').value || '').trim().toLowerCase();

  if (estado.vistaActual === 'cotizaciones') {
    let cots = leerStorage(KEYS.COTIZACIONES, []);
    if (q) {
      cots = cots.filter(c =>
        formatoFolio(c.numero).includes(q) ||
        (c.cliente?.nombre || '').toLowerCase().includes(q)
      );
    }
    if (!cots.length) {
      cont.innerHTML = `<div class="empty-state">No hay cotizaciones guardadas.</div>`;
      return;
    }
    cont.innerHTML = cots.map(c => {
      const { total } = obtenerTotalesNota(c);
      return `
        <div class="card historial-card">
          <div class="historial-top">
            <div>
              <strong>COT-${formatoFolio(c.numero)}</strong> · ${escaparHTML(c.cliente?.nombre || 'Público general')}
              <div style="font-size:11px;color:#666">${escaparHTML(c.cliente?.fecha || '')} · ${c.productos?.length || 0} art.</div>
            </div>
            <span class="badge-estado iva">📄 COTIZACIÓN</span>
          </div>
          <div class="historial-montos">
            <span>Total cotizado: <strong>${formatoMoneda(total)}</strong></span>
          </div>
          <div class="historial-acciones">
            <button type="button" class="btn-card-action" onclick="abrirCotizacion('${c.id}')">👁️ Editar</button>
            <button type="button" class="btn-card-action wa" onclick="compartirCotizacionId('${c.id}')">📲 WhatsApp</button>
            <button type="button" class="btn-card-action success" onclick="convertirCotizacionANota('${c.id}')">✅ Convertir a Nota</button>
            <button type="button" class="btn-card-action danger" onclick="eliminarCotizacion('${c.id}')">🗑️</button>
          </div>
        </div>
      `;
    }).join('');
    return;
  }

  let lista = leerStorage(KEYS.NOTAS, []);

  if (estado.vistaActual === 'pendientes') {
    lista = lista.filter(n => !n.cobrada && !n.cancelada);
  } else if (estado.vistaActual === 'iva') {
    lista = lista.filter(n => n.ivaActivo && !n.cancelada);
  }

  if (q) {
    lista = lista.filter(n =>
      formatoFolio(n.numero).includes(q) ||
      (n.cliente?.nombre || '').toLowerCase().includes(q)
    );
  }

  if (!lista.length) {
    cont.innerHTML = `<div class="empty-state">No hay notas para mostrar en esta sección.</div>`;
    return;
  }

  cont.innerHTML = lista.map(n => {
    const { total, anticipo, saldo } = obtenerTotalesNota(n);
    const estadoBadge = n.cancelada
      ? `<span class="badge-estado cancelada">✕ CANCELADA</span>`
      : (n.cobrada
          ? `<span class="badge-estado cobrada">✓ COBRADA</span>`
          : `<span class="badge-estado pendiente">🕒 POR COBRAR</span>`);

    const abonosResumen = (n.abonos && n.abonos.length)
      ? `<div style="font-size:11px;color:#27ae60;margin-top:4px">
           Abonos: ${n.abonos.map(a => `${a.fecha} (${formatoMoneda(a.monto)})`).join(' · ')}
         </div>`
      : '';

    return `
      <div class="card historial-card" style="${n.cancelada ? 'opacity:0.72' : ''}">
        <div class="historial-top">
          <div>
            <strong>Nota #${formatoFolio(n.numero)}</strong> · ${escaparHTML(n.cliente?.nombre || 'Público general')}
            <div style="font-size:11px;color:#666">${escaparHTML(n.cliente?.fecha || '')} · ${n.productos?.length || 0} art. · ${nombreMetodoPago(n.metodoPago)}</div>
          </div>
          ${estadoBadge}
        </div>

        <div class="historial-montos">
          <span>Total: <strong>${formatoMoneda(total)}</strong></span>
          ${anticipo > 0 ? `<span>Abonado: <strong>${formatoMoneda(anticipo)}</strong></span>` : ''}
          ${(!n.cobrada && !n.cancelada) ? `<span style="color:#e67e22">Saldo: <strong>${formatoMoneda(saldo)}</strong></span>` : ''}
        </div>
        ${abonosResumen}

        <div class="historial-acciones">
          <button type="button" class="btn-card-action" onclick="abrirNotaDesdeHistorial('${n.id}')">👁️ Abrir</button>
          <button type="button" class="btn-card-action" onclick="reimprimirDesdeHistorial('${n.id}')">🖨️ Ticket</button>
          ${(!n.cobrada && !n.cancelada) ? `<button type="button" class="btn-card-action success" onclick="registrarAbonoNota('${n.id}')">💵 Abonar / Liquidar</button>` : ''}
          ${!n.cancelada ? `<button type="button" class="btn-card-action danger" onclick="cancelarNotaConDevolucion('${n.id}')">❌ Cancelar</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function abrirCotizacion(id) {
  const cots = leerStorage(KEYS.COTIZACIONES, []);
  const cot = cots.find(c => c.id === id);
  if (!cot) return;
  cerrarVista('historial');
  cargarNotaEnEditor({ ...cot, esCotizacion: true });
  mostrarToast(`📄 Cotización COT-${formatoFolio(cot.numero)} cargada`);
}

function compartirCotizacionId(id) {
  const cots = leerStorage(KEYS.COTIZACIONES, []);
  const cot = cots.find(c => c.id === id);
  if (cot) compartirPorWhatsApp({ ...cot, esCotizacion: true });
}

function abrirNotaDesdeHistorial(id) {
  const historial = leerStorage(KEYS.NOTAS, []);
  const nota = historial.find(n => n.id === id);
  if (!nota) return;
  cerrarVista('historial');
  cargarNotaEnEditor(nota);
  mostrarToast(`📄 Nota #${formatoFolio(nota.numero)} cargada`);
}

function reimprimirDesdeHistorial(id) {
  const historial = leerStorage(KEYS.NOTAS, []);
  const nota = historial.find(n => n.id === id);
  if (nota) imprimirTicket58mm(nota);
}

/* ─── CATÁLOGO E INVENTARIO ─── */
function abrirModalCatalogo() {
  document.getElementById('catalogoNombreInput').value = '';
  document.getElementById('catalogoPrecioInput').value = '';
  document.getElementById('catalogoBusqueda').value = '';
  renderListaCatalogoModal();
  document.getElementById('overlayCatalogo').style.display = 'flex';
}

function agregarRapidoCatalogo() {
  const nombre = document.getElementById('catalogoNombreInput').value.trim();
  const precio = parseFloat(document.getElementById('catalogoPrecioInput').value) || 0;
  if (!nombre) {
    mostrarToast('⚠️ Escribe el nombre del producto');
    return;
  }
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  catalogo.unshift({
    id: generarId(),
    codigo: `PROD-${Math.floor(1000 + Math.random() * 9000)}`,
    nombre,
    precioUnitario: precio,
    stock: 0,
    minimo: 5,
    vecesUsado: 0,
  });
  guardarStorage(KEYS.CATALOGO, catalogo);
  document.getElementById('catalogoNombreInput').value = '';
  document.getElementById('catalogoPrecioInput').value = '';
  renderListaCatalogoModal();
  mostrarToast('⭐ Agregado al catálogo');
}

function renderListaCatalogoModal() {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const wrapBusq = document.getElementById('catalogoBusquedaWrap');
  wrapBusq.style.display = catalogo.length > 3 ? 'flex' : 'none';

  const q = (document.getElementById('catalogoBusqueda').value || '').trim().toLowerCase();
  const filtrados = q
    ? catalogo.filter(c => c.nombre.toLowerCase().includes(q) || (c.codigo || '').toLowerCase().includes(q))
    : catalogo;

  const lista = document.getElementById('catalogoLista');
  if (!filtrados.length) {
    lista.innerHTML = `<div class="empty-state">No hay productos en el catálogo.</div>`;
    return;
  }

  lista.innerHTML = filtrados.map(c => `
    <div class="catalogo-item" onclick="seleccionarDeCatalogo('${c.id}')">
      <div>
        <strong>${escaparHTML(c.nombre)}</strong>
        <div style="font-size:11px;color:#666">${c.codigo ? escaparHTML(c.codigo) + ' · ' : ''}Stock: ${c.stock ?? 0}</div>
      </div>
      <div style="font-weight:700;color:#2B3A8F">${formatoMoneda(c.precioUnitario)}</div>
    </div>
  `).join('');
}

function seleccionarDeCatalogo(id) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const prod = catalogo.find(c => c.id === id);
  if (!prod) return;
  agregarProductoANota(prod);
  document.getElementById('overlayCatalogo').style.display = 'none';
  mostrarToast(`＋ ${prod.nombre}`);
}

function accionGuardarInventario() {
  const nombre = document.getElementById('invNombreInput').value.trim();
  const codigo = document.getElementById('invCodigoInput').value.trim();
  const stock = parseFloat(document.getElementById('invStockInput').value);
  const precio = parseFloat(document.getElementById('invPrecioInput').value) || 0;

  if (!nombre) {
    mostrarToast('⚠️ Escribe el nombre del producto');
    return;
  }

  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const idx = catalogo.findIndex(c =>
    (codigo && c.codigo && c.codigo.toLowerCase() === codigo.toLowerCase()) ||
    c.nombre.trim().toLowerCase() === nombre.toLowerCase()
  );

  if (idx >= 0) {
    catalogo[idx].nombre = nombre;
    if (codigo) catalogo[idx].codigo = codigo;
    if (!isNaN(stock)) catalogo[idx].stock = stock;
    catalogo[idx].precioUnitario = precio;
  } else {
    catalogo.unshift({
      id: generarId(),
      codigo: codigo || `PROD-${Math.floor(1000 + Math.random() * 9000)}`,
      nombre,
      precioUnitario: precio,
      stock: isNaN(stock) ? 0 : stock,
      minimo: 5,
      vecesUsado: 0,
    });
  }

  guardarStorage(KEYS.CATALOGO, catalogo);
  document.getElementById('invNombreInput').value = '';
  document.getElementById('invCodigoInput').value = '';
  document.getElementById('invStockInput').value = '';
  document.getElementById('invPrecioInput').value = '';
  renderInventarioLista();
  mostrarToast('💾 Producto guardado en inventario');
}

function renderInventarioLista() {
  const cont = document.getElementById('inventarioLista');
  const catalogo = leerStorage(KEYS.CATALOGO, []);

  if (!catalogo.length) {
    cont.innerHTML = `<div class="empty-state">Aún no tienes productos registrados en el inventario.</div>`;
    return;
  }

  cont.innerHTML = catalogo.map(c => {
    const bajo = (parseFloat(c.stock) || 0) <= (c.minimo || 5);
    return `
      <div class="card historial-card">
        <div class="historial-top">
          <div>
            <strong>${escaparHTML(c.nombre)}</strong>
            <div style="font-size:11px;color:#666">Clave: ${escaparHTML(c.codigo || 'Sin clave')} · Precio: <strong>${formatoMoneda(c.precioUnitario)}</strong></div>
          </div>
          <span class="badge-estado ${bajo ? 'pendiente' : 'cobrada'}">Stock: ${c.stock ?? 0}</span>
        </div>
        <div class="historial-acciones">
          <button type="button" class="btn-card-action" onclick="editarProductoInventario('${c.id}')">✏️ Editar</button>
          <button type="button" class="btn-card-action" onclick="abrirEtiquetaProducto('${c.id}')">🏷️ Etiqueta</button>
          <button type="button" class="btn-card-action danger" onclick="eliminarProductoInventario('${c.id}')">🗑️ Eliminar</button>
        </div>
      </div>
    `;
  }).join('');
}

function editarProductoInventario(id) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const p = catalogo.find(c => c.id === id);
  if (!p) return;
  document.getElementById('invNombreInput').value = p.nombre || '';
  document.getElementById('invCodigoInput').value = p.codigo || '';
  document.getElementById('invStockInput').value = p.stock ?? 0;
  document.getElementById('invPrecioInput').value = p.precioUnitario ?? 0;
  document.getElementById('vistaInventario').scrollTop = 0;
  mostrarToast('✏️ Edita los datos arriba y toca Guardar');
}

function eliminarProductoInventario(id) {
  if (!confirm('¿Eliminar este producto del inventario?')) return;
  const catalogo = leerStorage(KEYS.CATALOGO, []).filter(c => c.id !== id);
  guardarStorage(KEYS.CATALOGO, catalogo);
  renderInventarioLista();
  mostrarToast('🗑️ Producto eliminado');
}

/* ─── ETIQUETAS CON CÓDIGO DE BARRAS LINEAL ─── */
function abrirEtiquetaProducto(id) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const p = catalogo.find(c => c.id === id);
  if (!p) return;
  const cfg = leerStorage(KEYS.CONFIG, { nombre: 'MI NEGOCIO' });
  const codigo = p.codigo || 'PROD-0001';

  document.getElementById('etiquetaEmpresa').textContent = (cfg.nombre || 'MI NEGOCIO').toUpperCase();
  document.getElementById('etiquetaCodigoTxt').textContent = codigo;
  document.getElementById('etiquetaNombreTxt').textContent = p.nombre;
  document.getElementById('etiquetaPrecioTxt').textContent = formatoMoneda(p.precioUnitario);

  const box = document.getElementById('etiquetaQrContainer');
  box.innerHTML = `<svg id="barcodeSvg"></svg>`;
  if (window.JsBarcode) {
    try {
      JsBarcode('#barcodeSvg', codigo, {
        format: 'CODE128',
        width: 1.7,
        height: 44,
        displayValue: false,
        margin: 2,
      });
    } catch (e) {
      box.textContent = codigo;
    }
  }

  document.getElementById('overlayEtiqueta').style.display = 'flex';
}

/* ─── ESCÁNER DE CÁMARA CON CONFIRMACIÓN ─── */
function abrirEscaner() {
  if (estado.cobrada || estado.cancelada) {
    mostrarToast('🔒 Nota bloqueada');
    return;
  }
  estado.escanerConteo = 0;
  estado.codigoPendienteConfirm = null;
  document.getElementById('escanerContador').textContent = 'Productos agregados en esta sesión: 0';
  document.getElementById('escanerConfirmCard').style.display = 'none';
  document.getElementById('escanerEstado').textContent = 'Iniciando cámara...';
  document.getElementById('overlayEscaner').style.display = 'flex';

  if (!window.Html5Qrcode) {
    document.getElementById('escanerEstado').textContent = '⚠️ Librería de escáner no cargada.';
    return;
  }

  estado.escanerInstancia = new Html5Qrcode('readerEscaner');
  estado.escanerInstancia.start(
    { facingMode: 'environment' },
    { fps: 10, qrbox: { width: 240, height: 140 } },
    onCodigoEscaneado,
    () => {}
  ).then(() => {
    estado.escanerActivo = true;
    document.getElementById('escanerEstado').textContent = 'Cámara lista · Apunta al código';
  }).catch(() => {
    document.getElementById('escanerEstado').textContent = '⚠️ No se pudo acceder a la cámara.';
  });
}

function onCodigoEscaneado(decodedText) {
  const ahora = Date.now();
  if (decodedText === estado.ultimoCodigoLeido && (ahora - estado.ultimoTiempoLeido) < 2000) return;
  estado.ultimoCodigoLeido = decodedText;
  estado.ultimoTiempoLeido = ahora;

  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const encontrado = catalogo.find(c => (c.codigo || '').trim().toLowerCase() === decodedText.trim().toLowerCase());

  if (encontrado) {
    estado.codigoPendienteConfirm = encontrado;
    document.getElementById('escanerConfirmNombre').textContent = encontrado.nombre;
    document.getElementById('escanerConfirmMeta').textContent = `Clave: ${encontrado.codigo} · Stock: ${encontrado.stock ?? 0}`;
    document.getElementById('escanerConfirmPrecio').textContent = formatoMoneda(encontrado.precioUnitario);
    document.getElementById('escanerConfirmCard').style.display = 'block';
    document.getElementById('escanerEstado').textContent = '✓ Código detectado';
  } else {
    estado.codigoPendienteConfirm = { codigo: decodedText, nombre: `Producto ${decodedText}`, precioUnitario: 0 };
    document.getElementById('escanerConfirmNombre').textContent = `Código no registrado: ${decodedText}`;
    document.getElementById('escanerConfirmMeta').textContent = 'Se agregará con precio $0.00 para editar';
    document.getElementById('escanerConfirmPrecio').textContent = '$0.00';
    document.getElementById('escanerConfirmCard').style.display = 'block';
    document.getElementById('escanerEstado').textContent = '⚠️ Código nuevo detectado';
  }
}

function confirmarProductoEscaneado() {
  if (!estado.codigoPendienteConfirm) return;
  agregarProductoANota(estado.codigoPendienteConfirm);
  estado.escanerConteo += 1;
  document.getElementById('escanerContador').textContent = `Productos agregados en esta sesión: ${estado.escanerConteo}`;
  document.getElementById('escanerConfirmCard').style.display = 'none';
  estado.codigoPendienteConfirm = null;
  mostrarToast('＋ Producto agregado');
}

function cerrarEscaner() {
  if (estado.escanerInstancia && estado.escanerActivo) {
    estado.escanerInstancia.stop().catch(() => {}).finally(() => {
      estado.escanerActivo = false;
      document.getElementById('overlayEscaner').style.display = 'none';
    });
  } else {
    document.getElementById('overlayEscaner').style.display = 'none';
  }
}

/* ─── GASTOS (REGISTRAR, EDITAR Y ELIMINAR) ─── */
function setGastoCat(btn, cat) {
  estado.gastoCategoria = cat;
  document.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
  if (btn) {
    btn.classList.add('active');
  } else {
    const match = Array.from(document.querySelectorAll('.cat-btn')).find(b => b.dataset.cat === cat);
    if (match) match.classList.add('active');
  }
}

function accionGuardarGasto() {
  const concepto = document.getElementById('gastoConcepto').value.trim();
  const monto = parseFloat(document.getElementById('gastoMonto').value);
  const fecha = document.getElementById('gastoFecha').value || hoyISO();

  if (!concepto || isNaN(monto) || monto <= 0) {
    mostrarToast('⚠️ Completa concepto y monto válido');
    return;
  }

  const gastos = leerStorage(KEYS.GASTOS, []);

  if (estado.editandoGastoId) {
    const idx = gastos.findIndex(g => g.id === estado.editandoGastoId);
    if (idx >= 0) {
      gastos[idx] = {
        ...gastos[idx],
        categoria: estado.gastoCategoria,
        concepto,
        monto,
        fecha,
      };
    }
    guardarStorage(KEYS.GASTOS, gastos);
    cancelarEdicionGasto();
    renderGastosVista();
    mostrarToast('✏️ Gasto actualizado');
    return;
  }

  gastos.unshift({
    id: generarId(),
    categoria: estado.gastoCategoria,
    concepto,
    monto,
    fecha,
  });
  guardarStorage(KEYS.GASTOS, gastos);

  document.getElementById('gastoConcepto').value = '';
  document.getElementById('gastoMonto').value = '';
  renderGastosVista();
  mostrarToast('💸 Gasto registrado');
}

function editarGasto(id) {
  const gastos = leerStorage(KEYS.GASTOS, []);
  const g = gastos.find(item => item.id === id);
  if (!g) return;

  estado.editandoGastoId = id;
  setGastoCat(null, g.categoria || '📋 Otros');
  document.getElementById('gastoConcepto').value = g.concepto || '';
  document.getElementById('gastoMonto').value = g.monto || '';
  document.getElementById('gastoFecha').value = g.fecha || hoyISO();

  document.getElementById('gastoFormTitulo').textContent = 'EDITANDO GASTO';
  document.getElementById('btnGuardarGasto').textContent = '💾 Actualizar Gasto';
  document.getElementById('btnCancelarEditGasto').style.display = 'inline-block';
  document.getElementById('vistaGastos').scrollTop = 0;
}

function cancelarEdicionGasto() {
  estado.editandoGastoId = null;
  document.getElementById('gastoConcepto').value = '';
  document.getElementById('gastoMonto').value = '';
  document.getElementById('gastoFecha').value = hoyISO();
  document.getElementById('gastoFormTitulo').textContent = 'REGISTRAR NUEVO GASTO';
  document.getElementById('btnGuardarGasto').textContent = '💾 Registrar Gasto';
  document.getElementById('btnCancelarEditGasto').style.display = 'none';
}

function eliminarGasto(id) {
  if (!confirm('¿Eliminar este gasto?')) return;
  const gastos = leerStorage(KEYS.GASTOS, []).filter(g => g.id !== id);
  guardarStorage(KEYS.GASTOS, gastos);
  if (estado.editandoGastoId === id) cancelarEdicionGasto();
  renderGastosVista();
  mostrarToast('🗑️ Gasto eliminado');
}

function renderGastosVista() {
  const gastos = leerStorage(KEYS.GASTOS, []);
  const hoy = hoyISO();
  const mesPref = hoy.slice(0, 7);

  const totalHoy = gastos.filter(g => g.fecha === hoy).reduce((s, g) => s + (parseFloat(g.monto) || 0), 0);
  const totalMes = gastos.filter(g => (g.fecha || '').startsWith(mesPref)).reduce((s, g) => s + (parseFloat(g.monto) || 0), 0);

  document.getElementById('gastoHoy').textContent = formatoMoneda(totalHoy);
  document.getElementById('gastoMes').textContent = formatoMoneda(totalMes);

  const lista = document.getElementById('listaGastos');
  if (!gastos.length) {
    lista.innerHTML = `<div class="empty-state">No hay gastos registrados.</div>`;
    return;
  }

  lista.innerHTML = gastos.map(g => `
    <div class="card historial-card">
      <div class="historial-top">
        <div>
          <strong>${escaparHTML(g.concepto)}</strong>
          <div style="font-size:11px;color:#666">${escaparHTML(g.categoria)} · ${escaparHTML(g.fecha)}</div>
        </div>
        <div style="font-weight:700;color:#e67e22">${formatoMoneda(g.monto)}</div>
      </div>
      <div class="historial-acciones">
        <button type="button" class="btn-card-action" onclick="editarGasto('${g.id}')">✏️ Editar</button>
        <button type="button" class="btn-card-action danger" onclick="eliminarGasto('${g.id}')">🗑️ Eliminar</button>
      </div>
    </div>
  `).join('');
}

/* ─── CLIENTES (USAR EN NOTA, EDITAR Y ELIMINAR) ─── */
function renderClientesVista() {
  const clientes = leerStorage(KEYS.CLIENTES, []);
  const historial = leerStorage(KEYS.NOTAS, []).filter(n => !n.cancelada);
  const cont = document.getElementById('clientesLista');

  if (!clientes.length) {
    cont.innerHTML = `<div class="empty-state">Aún no tienes clientes guardados.</div>`;
    return;
  }

  cont.innerHTML = clientes.map((c, idx) => {
    const notasCli = historial.filter(n => (n.cliente?.nombre || '').trim().toLowerCase() === c.nombre.trim().toLowerCase());
    const comprado = notasCli.reduce((s, n) => s + obtenerTotalesNota(n).total, 0);
    return `
      <div class="card historial-card">
        <div class="historial-top">
          <div>
            <strong>${escaparHTML(c.nombre)}</strong>
            <div style="font-size:11px;color:#666">${escaparHTML(c.telefono || 'Sin teléfono')} ${c.email ? '· ' + escaparHTML(c.email) : ''}</div>
            ${c.direccion ? `<div style="font-size:11px;color:#777">${escaparHTML(c.direccion)}</div>` : ''}
          </div>
          <div style="text-align:right">
            <div style="font-weight:700;color:#2B3A8F">${formatoMoneda(comprado)}</div>
            <div style="font-size:10px;color:#666">${notasCli.length} nota(s)</div>
          </div>
        </div>
        <div class="historial-acciones">
          <button type="button" class="btn-card-action success" onclick="usarClienteEnNota(${idx})">📝 Usar en nota</button>
          <button type="button" class="btn-card-action" onclick="editarCliente(${idx})">✏️ Editar</button>
          <button type="button" class="btn-card-action danger" onclick="eliminarCliente(${idx})">🗑️ Eliminar</button>
        </div>
      </div>
    `;
  }).join('');
}

function usarClienteEnNota(idx) {
  const clientes = leerStorage(KEYS.CLIENTES, []);
  const c = clientes[idx];
  if (!c) return;
  cerrarVista('clientes');
  if (estado.cobrada || estado.cancelada) {
    accionNuevaNota(true);
  }
  document.getElementById('clienteNombre').value = c.nombre || '';
  document.getElementById('clienteTelefono').value = c.telefono || '';
  document.getElementById('clienteDireccion').value = c.direccion || '';
  document.getElementById('clienteEmail').value = c.email || '';
  guardarBorrador();
  mostrarToast(`👤 Cliente "${c.nombre}" cargado en la nota`);
}

function editarCliente(idx) {
  const clientes = leerStorage(KEYS.CLIENTES, []);
  const c = clientes[idx];
  if (!c) return;
  estado.editandoClienteIdx = idx;
  document.getElementById('editCliNombre').value = c.nombre || '';
  document.getElementById('editCliTelefono').value = c.telefono || '';
  document.getElementById('editCliEmail').value = c.email || '';
  document.getElementById('editCliDireccion').value = c.direccion || '';
  document.getElementById('clienteEditCard').style.display = 'block';
  document.getElementById('vistaClientes').scrollTop = 0;
}

function guardarEdicionCliente() {
  if (estado.editandoClienteIdx === null) return;
  const nombre = document.getElementById('editCliNombre').value.trim();
  if (!nombre) {
    mostrarToast('⚠️ El nombre no puede quedar vacío');
    return;
  }
  const clientes = leerStorage(KEYS.CLIENTES, []);
  if (!clientes[estado.editandoClienteIdx]) return;

  clientes[estado.editandoClienteIdx] = {
    nombre,
    telefono: document.getElementById('editCliTelefono').value.trim(),
    email: document.getElementById('editCliEmail').value.trim(),
    direccion: document.getElementById('editCliDireccion').value.trim(),
  };
  guardarStorage(KEYS.CLIENTES, clientes);
  cancelarEdicionCliente();
  renderClientesVista();
  mostrarToast('💾 Datos del cliente actualizados');
}

function cancelarEdicionCliente() {
  estado.editandoClienteIdx = null;
  const card = document.getElementById('clienteEditCard');
  if (card) card.style.display = 'none';
}

function eliminarCliente(idx) {
  if (!confirm('¿Eliminar este cliente del directorio? (Sus notas históricas no se borrarán)')) return;
  const clientes = leerStorage(KEYS.CLIENTES, []);
  clientes.splice(idx, 1);
  guardarStorage(KEYS.CLIENTES, clientes);
  if (estado.editandoClienteIdx === idx) cancelarEdicionCliente();
  renderClientesVista();
  mostrarToast('🗑️ Cliente eliminado');
}

/* ═══════════════════════════════════════════════════════
   CENTRO DE REPORTES (4 PESTAÑAS: CORTE, FINANZAS, EXCEL, RESPALDO)
   ═══════════════════════════════════════════════════════ */
function cambiarTabReporte(tab) {
  estado.tabReporteActual = tab;
  document.querySelectorAll('.reporte-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  if (tab === 'corte') renderTabCorteCaja();
  else if (tab === 'finanzas') renderTabFinanzas();
  else if (tab === 'excel') renderTabExcel();
  else if (tab === 'respaldo') renderTabRespaldo();
}

function sumarPorMetodoCorte(ref, metodo, monto) {
  const m = parseFloat(monto) || 0;
  if (metodo === 'transferencia') ref.transferenciaVentas += m;
  else if (metodo === 'tarjeta') ref.tarjetaVentas += m;
  else ref.efectivoVentas += m;
}

function calcularDatosCorte(fechaCorte) {
  const historial = leerStorage(KEYS.NOTAS, []).filter(n => !n.cancelada);
  const gastos = leerStorage(KEYS.GASTOS, []);

  const res = {
    fechaCorte,
    notasCobradasDia: 0,
    efectivoVentas: 0,
    transferenciaVentas: 0,
    tarjetaVentas: 0,
    totalIngresosDia: 0,
    gastosDia: 0,
    efectivoNetoCaja: 0,
  };

  historial.forEach(n => {
    const fechaNota = n.fechaCobro || n.cliente?.fecha || '';
    const { total, anticipo } = obtenerTotalesNota(n);
    const tieneAbonos = Array.isArray(n.abonos) && n.abonos.length > 0;

    if (tieneAbonos) {
      n.abonos.forEach(a => {
        if (a.fecha === fechaCorte) {
          sumarPorMetodoCorte(res, a.metodo || n.metodoPago, a.monto);
        }
      });
      const sumaAbonos = n.abonos.reduce((s, a) => s + (parseFloat(a.monto) || 0), 0);
      if (n.cobrada && fechaNota === fechaCorte && total > sumaAbonos) {
        sumarPorMetodoCorte(res, n.metodoPago, total - sumaAbonos);
      }
      if (n.cobrada && fechaNota === fechaCorte) res.notasCobradasDia++;
    } else if (n.cobrada && fechaNota === fechaCorte) {
      res.notasCobradasDia++;
      sumarPorMetodoCorte(res, n.metodoPago, total);
    } else if (!n.cobrada && (n.cliente?.fecha === fechaCorte) && anticipo > 0) {
      sumarPorMetodoCorte(res, n.metodoPago, anticipo);
    }
  });

  res.gastosDia = gastos
    .filter(g => g.fecha === fechaCorte)
    .reduce((s, g) => s + (parseFloat(g.monto) || 0), 0);

  res.totalIngresosDia = res.efectivoVentas + res.transferenciaVentas + res.tarjetaVentas;
  res.efectivoNetoCaja = res.efectivoVentas - res.gastosDia;

  return res;
}

function cambiarFechaCorte(nuevaFecha) {
  estado.fechaCorte = nuevaFecha || hoyISO();
  renderTabCorteCaja();
}

function moverDiaCorte(delta) {
  estado.fechaCorte = sumarDiasISO(estado.fechaCorte || hoyISO(), delta);
  renderTabCorteCaja();
}

function imprimirCorte58mm() {
  const cfg = leerStorage(KEYS.CONFIG, { nombre: 'MI NEGOCIO' });
  const c = calcularDatosCorte(estado.fechaCorte || hoyISO());
  const ventana = window.open('', '_blank', 'width=320,height=540');
  if (!ventana) { window.print(); return; }

  ventana.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <title>Corte de Caja ${c.fechaCorte}</title>
      <style>
        @page { margin: 0; size: 58mm auto; }
        body { font-family: 'Courier New', monospace; width: 54mm; margin: 0 auto; padding: 4mm 2mm; color: #000; font-size: 11px; }
        .center { text-align: center; }
        .line { border-top: 1px dashed #000; margin: 5px 0; }
        table { width: 100%; border-collapse: collapse; }
        td { padding: 2px 0; }
      </style>
    </head>
    <body>
      <div class="center">
        <strong style="font-size:13px">${escaparHTML(cfg.nombre || 'CORTE DE CAJA')}</strong><br/>
        <strong>CORTE DE CAJA DIARIO</strong><br/>
        <span>Fecha: ${c.fechaCorte}</span>
      </div>
      <div class="line"></div>
      <table>
        <tr><td>Notas liquidadas:</td><td style="text-align:right">${c.notasCobradasDia}</td></tr>
        <tr><td>Ing. Efectivo:</td><td style="text-align:right">${formatoMoneda(c.efectivoVentas)}</td></tr>
        <tr><td>Ing. Transferencia:</td><td style="text-align:right">${formatoMoneda(c.transferenciaVentas)}</td></tr>
        <tr><td>Ing. Tarjeta:</td><td style="text-align:right">${formatoMoneda(c.tarjetaVentas)}</td></tr>
        <tr><td><strong>TOTAL INGRESOS:</strong></td><td style="text-align:right"><strong>${formatoMoneda(c.totalIngresosDia)}</strong></td></tr>
      </table>
      <div class="line"></div>
      <table>
        <tr><td>Gastos del día:</td><td style="text-align:right">-${formatoMoneda(c.gastosDia)}</td></tr>
        <tr><td><strong>EFECTIVO EN CAJA:</strong></td><td style="text-align:right"><strong>${formatoMoneda(c.efectivoNetoCaja)}</strong></td></tr>
      </table>
      <div class="line"></div>
      <div class="center" style="font-size:10px;margin-top:8px">Firma de cierre:<br/><br/>______________________</div>
      <script>window.onload = function() { window.print(); setTimeout(() => window.close(), 400); };</script>
    </body>
    </html>
  `);
  ventana.document.close();
}

function compartirCorteWhatsApp() {
  const cfg = leerStorage(KEYS.CONFIG, { nombre: 'Mi Negocio' });
  const c = calcularDatosCorte(estado.fechaCorte || hoyISO());
  let txt = `*CORTE DE CAJA — ${cfg.nombre || 'Mi Negocio'}*\n`;
  txt += `📅 Fecha: *${c.fechaCorte}*\n\n`;
  txt += `💵 Efectivo recibido: ${formatoMoneda(c.efectivoVentas)}\n`;
  txt += `🏦 Transferencias: ${formatoMoneda(c.transferenciaVentas)}\n`;
  txt += `💳 Cobros con tarjeta: ${formatoMoneda(c.tarjetaVentas)}\n`;
  txt += `📈 Total ingresos día: *${formatoMoneda(c.totalIngresosDia)}*\n`;
  txt += `💸 Gastos del día: -${formatoMoneda(c.gastosDia)}\n\n`;
  txt += `✅ *EFECTIVO NETO EN CAJA: ${formatoMoneda(c.efectivoNetoCaja)}*`;
  window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank');
}

function renderTabCorteCaja() {
  const corte = calcularDatosCorte(estado.fechaCorte || hoyISO());
  const esHoy = corte.fechaCorte === hoyISO();

  document.getElementById('reportesBody').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:10px">
      <div class="reporte-fecha-nav">
        <button type="button" class="reporte-fecha-btn" onclick="moverDiaCorte(-1)" title="Día anterior">‹</button>
        <div style="display:flex;align-items:center;gap:6px">
          <input type="date" id="fechaCorteInput" class="reporte-fecha-input" value="${corte.fechaCorte}" onchange="cambiarFechaCorte(this.value)" />
          ${!esHoy ? `<button type="button" class="btn-outline-gray" onclick="cambiarFechaCorte('${hoyISO()}')">Hoy</button>` : ''}
        </div>
        <button type="button" class="reporte-fecha-btn" onclick="moverDiaCorte(1)" title="Día siguiente">›</button>
      </div>

      <div class="corte-caja-destacado">
        <span class="corte-caja-destacado-label">EFECTIVO NETO ESPERADO EN CAJA</span>
        <span class="corte-caja-destacado-monto">${formatoMoneda(corte.efectivoNetoCaja)}</span>
        <span class="corte-caja-destacado-sub">Efectivo recibido (${formatoMoneda(corte.efectivoVentas)}) − Gastos del día (${formatoMoneda(corte.gastosDia)})</span>
      </div>

      <div class="finanzas-resumen">
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">💵 EFECTIVO</span>
          <span class="finanza-kpi-value" style="color:#27ae60">${formatoMoneda(corte.efectivoVentas)}</span>
        </div>
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">🏦 TRANSFERENCIAS</span>
          <span class="finanza-kpi-value" style="color:#2B3A8F">${formatoMoneda(corte.transferenciaVentas)}</span>
        </div>
      </div>

      <div class="finanzas-resumen">
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">💳 TARJETA</span>
          <span class="finanza-kpi-value" style="color:#8e44ad">${formatoMoneda(corte.tarjetaVentas)}</span>
        </div>
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">💸 GASTOS DÍA</span>
          <span class="finanza-kpi-value" style="color:#e74c3c">-${formatoMoneda(corte.gastosDia)}</span>
        </div>
      </div>

      <div class="card" style="padding:12px 14px">
        <div class="total-row">
          <span class="total-label">TOTAL INGRESOS DEL DÍA (TODOS LOS MÉTODOS)</span>
          <span class="total-value" style="color:#2B3A8F">${formatoMoneda(corte.totalIngresosDia)}</span>
        </div>
      </div>

      <div class="historial-acciones">
        <button type="button" class="btn-cobrar" style="flex:1" onclick="imprimirCorte58mm()">🖨️ Imprimir Corte 58mm</button>
        <button type="button" class="btn-whatsapp" style="flex:1" onclick="compartirCorteWhatsApp()">📲 Enviar por WhatsApp</button>
      </div>
    </div>
  `;
}

function renderTabFinanzas() {
  const historial = leerStorage(KEYS.NOTAS, []).filter(n => !n.cancelada);
  const gastos = leerStorage(KEYS.GASTOS, []);

  const cobradas = historial.filter(n => n.cobrada);
  const pendientes = historial.filter(n => !n.cobrada);

  const ventasCobradas = cobradas.reduce((s, n) => s + obtenerTotalesNota(n).total, 0);
  const abonosEnPendientes = pendientes.reduce((s, n) => s + obtenerTotalesNota(n).anticipo, 0);
  const porCobrar = pendientes.reduce((s, n) => s + obtenerTotalesNota(n).saldo, 0);
  const totalGastos = gastos.reduce((s, g) => s + (parseFloat(g.monto) || 0), 0);
  const ingresoReal = ventasCobradas + abonosEnPendientes;
  const utilidad = ingresoReal - totalGastos;

  const prodMap = new Map();
  historial.forEach(n => {
    (n.productos || []).forEach(p => {
      const nombre = (p.nombre || '').trim();
      if (!nombre) return;
      const key = nombre.toLowerCase();
      const cant = parseFloat(p.cantidad) || 0;
      const imp = cant * (parseFloat(p.precioUnitario) || 0);
      if (!prodMap.has(key)) prodMap.set(key, { nombre, piezas: 0, total: 0 });
      const entry = prodMap.get(key);
      entry.piezas += cant;
      entry.total += imp;
    });
  });
  const topProds = Array.from(prodMap.values()).sort((a, b) => b.total - a.total).slice(0, 5);

  const topProdsHTML = topProds.length
    ? topProds.map((p, i) => `
        <div class="total-row" style="padding:9px 14px;border-bottom:1px solid #f0f1f5">
          <div>
            <strong style="font-size:13px">${i + 1}. ${escaparHTML(p.nombre)}</strong>
            <div style="font-size:11px;color:#777">${p.piezas} pieza(s) vendida(s)</div>
          </div>
          <strong style="color:#2B3A8F">${formatoMoneda(p.total)}</strong>
        </div>
      `).join('')
    : `<div style="padding:16px;text-align:center;font-size:12px;color:#888">Aún no hay productos vendidos.</div>`;

  const catMap = new Map();
  gastos.forEach(g => {
    const cat = g.categoria || '📋 Otros';
    catMap.set(cat, (catMap.get(cat) || 0) + (parseFloat(g.monto) || 0));
  });
  const gastosCatHTML = catMap.size
    ? Array.from(catMap.entries()).map(([cat, monto]) => `
        <div class="total-row" style="padding:9px 14px;border-bottom:1px solid #f0f1f5">
          <span class="total-label">${escaparHTML(cat)}</span>
          <strong style="color:#e67e22">${formatoMoneda(monto)}</strong>
        </div>
      `).join('')
    : `<div style="padding:16px;text-align:center;font-size:12px;color:#888">Sin gastos registrados.</div>`;

  document.getElementById('reportesBody').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:10px">
      <div class="finanzas-resumen">
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">INGRESO COBRADO</span>
          <span class="finanza-kpi-value" style="color:#27ae60">${formatoMoneda(ingresoReal)}</span>
        </div>
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">POR COBRAR</span>
          <span class="finanza-kpi-value" style="color:#e67e22">${formatoMoneda(porCobrar)}</span>
        </div>
      </div>

      <div class="finanzas-resumen">
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">GASTOS TOTALES</span>
          <span class="finanza-kpi-value" style="color:#e74c3c">${formatoMoneda(totalGastos)}</span>
        </div>
        <div class="finanza-kpi">
          <span class="finanza-kpi-label">UTILIDAD NETA</span>
          <span class="finanza-kpi-value" style="color:${utilidad >= 0 ? '#2B3A8F' : '#e74c3c'}">${formatoMoneda(utilidad)}</span>
        </div>
      </div>

      <div class="card">
        <div class="seccion-header">
          <span class="seccion-icon">🏆</span>
          <span class="seccion-title">TOP 5 PRODUCTOS MÁS VENDIDOS</span>
        </div>
        <div>${topProdsHTML}</div>
      </div>

      <div class="card">
        <div class="seccion-header" style="background:#e67e22">
          <span class="seccion-icon">💸</span>
          <span class="seccion-title">GASTOS POR CATEGORÍA</span>
        </div>
        <div>${gastosCatHTML}</div>
      </div>
    </div>
  `;
}

function escaparCSV(valor) {
  const s = String(valor ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

function descargarArchivoCSV(nombreArchivo, filas) {
  const contenido = '\uFEFF' + filas.map(f => f.map(escaparCSV).join(',')).join('\r\n');
  const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  mostrarToast(`📑 Descargado: ${nombreArchivo}`);
}

function exportarVentasCSV() {
  const historial = leerStorage(KEYS.NOTAS, []);
  if (!historial.length) {
    mostrarToast('⚠️ No hay notas para exportar');
    return;
  }
  const filas = [
    ['Folio', 'Fecha', 'Cliente', 'Teléfono', 'Vendedor', 'Subtotal', 'IVA', 'Total', 'Abonado', 'Saldo', 'Método de Pago', 'IVA Activo', 'Facturada', 'Estado']
  ];
  historial.forEach(n => {
    const { subtotal, iva, total, anticipo, saldo } = obtenerTotalesNota(n);
    const est = n.cancelada ? 'Cancelada' : (n.cobrada ? 'Cobrada' : 'Por Cobrar');
    filas.push([
      formatoFolio(n.numero),
      n.cliente?.fecha || '',
      n.cliente?.nombre || 'Público general',
      n.cliente?.telefono || '',
      n.cliente?.vendedor || '',
      subtotal.toFixed(2),
      iva.toFixed(2),
      total.toFixed(2),
      anticipo.toFixed(2),
      saldo.toFixed(2),
      nombreMetodoPago(n.metodoPago),
      n.ivaActivo ? 'Sí' : 'No',
      n.facturada ? 'Sí' : 'No',
      est
    ]);
  });
  descargarArchivoCSV(`Ventas_${hoyISO()}.csv`, filas);
}

function exportarInventarioCSV() {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  if (!catalogo.length) {
    mostrarToast('⚠️ No hay productos en inventario');
    return;
  }
  const filas = [
    ['Clave', 'Producto', 'Precio Unitario', 'Stock Actual', 'Stock Mínimo', 'Valor en Inventario']
  ];
  catalogo.forEach(c => {
    const stock = parseFloat(c.stock) || 0;
    const precio = parseFloat(c.precioUnitario) || 0;
    filas.push([
      c.codigo || '',
      c.nombre || '',
      precio.toFixed(2),
      stock,
      c.minimo ?? 5,
      (stock * precio).toFixed(2)
    ]);
  });
  descargarArchivoCSV(`Inventario_${hoyISO()}.csv`, filas);
}

function exportarGastosCSV() {
  const gastos = leerStorage(KEYS.GASTOS, []);
  if (!gastos.length) {
    mostrarToast('⚠️ No hay gastos para exportar');
    return;
  }
  const filas = [
    ['Fecha', 'Categoría', 'Concepto', 'Monto']
  ];
  gastos.forEach(g => {
    filas.push([
      g.fecha || '',
      g.categoria || '',
      g.concepto || '',
      (parseFloat(g.monto) || 0).toFixed(2)
    ]);
  });
  descargarArchivoCSV(`Gastos_${hoyISO()}.csv`, filas);
}

function renderTabExcel() {
  const totalNotas = leerStorage(KEYS.NOTAS, []).length;
  const totalProds = leerStorage(KEYS.CATALOGO, []).length;
  const totalGastos = leerStorage(KEYS.GASTOS, []).length;

  document.getElementById('reportesBody').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:12px">
      <div class="card">
        <div class="seccion-header" style="background:#27ae60">
          <span class="seccion-icon">📑</span>
          <span class="seccion-title">EXPORTAR REPORTES A EXCEL (.CSV)</span>
        </div>
        <div class="seccion-body" style="gap:12px">
          <p style="font-size:12px;color:#555;line-height:1.4">
            Descarga tus tablas listas para abrir directamente en <strong>Microsoft Excel</strong>, <strong>Numbers (iPhone)</strong> o <strong>Google Sheets</strong>.
          </p>

          <button type="button" class="btn-cobrar" onclick="exportarVentasCSV()">
            📊 Descargar Reporte de Ventas (${totalNotas} notas)
          </button>

          <button type="button" class="btn-cobrar" style="background:#27ae60" onclick="exportarInventarioCSV()">
            📦 Descargar Inventario Actual (${totalProds} productos)
          </button>

          <button type="button" class="btn-por-cobrar" onclick="exportarGastosCSV()">
            💸 Descargar Historial de Gastos (${totalGastos} registros)
          </button>
        </div>
      </div>
    </div>
  `;
}

function descargarRespaldoJSON() {
  const paquete = {
    app: 'NotaDeRemisionPWA',
    version: 3,
    exportadoEn: new Date().toISOString(),
    datos: {
      notas: leerStorage(KEYS.NOTAS, []),
      cotizaciones: leerStorage(KEYS.COTIZACIONES, []),
      catalogo: leerStorage(KEYS.CATALOGO, []),
      clientes: leerStorage(KEYS.CLIENTES, []),
      gastos: leerStorage(KEYS.GASTOS, []),
      config: leerStorage(KEYS.CONFIG, {}),
    }
  };

  const jsonStr = JSON.stringify(paquete, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Respaldo_NotaRemision_${hoyISO()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  mostrarToast('💾 Respaldo descargado correctamente ✓');
}

function restaurarRespaldoJSON(inputEl) {
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const parsed = JSON.parse(e.target.result);
      const datos = parsed && parsed.datos ? parsed.datos : parsed;

      if (!datos || (!Array.isArray(datos.notas) && !Array.isArray(datos.catalogo))) {
        mostrarToast('⚠️ El archivo no es un respaldo válido');
        inputEl.value = '';
        return;
      }

      const ok = confirm(
        `¿Restaurar esta copia de seguridad?\n\n` +
        `• Notas: ${(datos.notas || []).length}\n` +
        `• Cotizaciones: ${(datos.cotizaciones || []).length}\n` +
        `• Productos: ${(datos.catalogo || []).length}\n` +
        `• Clientes: ${(datos.clientes || []).length}\n` +
        `• Gastos: ${(datos.gastos || []).length}\n\n` +
        `Esto reemplazará los datos actuales en este dispositivo.`
      );

      if (!ok) {
        inputEl.value = '';
        return;
      }

      if (Array.isArray(datos.notas)) guardarStorage(KEYS.NOTAS, datos.notas);
      if (Array.isArray(datos.cotizaciones)) guardarStorage(KEYS.COTIZACIONES, datos.cotizaciones);
      if (Array.isArray(datos.catalogo)) guardarStorage(KEYS.CATALOGO, datos.catalogo);
      if (Array.isArray(datos.clientes)) guardarStorage(KEYS.CLIENTES, datos.clientes);
      if (Array.isArray(datos.gastos)) guardarStorage(KEYS.GASTOS, datos.gastos);
      if (datos.config && typeof datos.config === 'object') guardarStorage(KEYS.CONFIG, datos.config);

      NotaDB.remove(KEYS.BORRADOR);
      mostrarToast('✅ Datos restaurados en IndexedDB. Recargando...');
      setTimeout(() => location.reload(), 900);
    } catch (err) {
      mostrarToast('⚠️ Error al leer el archivo JSON');
      inputEl.value = '';
    }
  };
  reader.readAsText(file);
}

function renderTabRespaldo() {
  const nNotas = leerStorage(KEYS.NOTAS, []).length;
  const nCots = leerStorage(KEYS.COTIZACIONES, []).length;
  const nProds = leerStorage(KEYS.CATALOGO, []).length;
  const nClientes = leerStorage(KEYS.CLIENTES, []).length;
  const nGastos = leerStorage(KEYS.GASTOS, []).length;

  document.getElementById('reportesBody').innerHTML = `
    <div style="display:flex;flex-direction:column;gap:12px">
      <div class="card">
        <div class="seccion-header">
          <span class="seccion-icon">💾</span>
          <span class="seccion-title">COPIA DE SEGURIDAD COMPLETA</span>
        </div>
        <div class="seccion-body" style="gap:10px">
          <p style="font-size:12px;color:#555;line-height:1.45">
            Guarda una copia completa de tu negocio en un archivo <strong>.json</strong> (puedes enviártelo por WhatsApp o guardarlo en iCloud / Google Drive).
          </p>

          <div style="background:#F4F6FA;padding:10px 12px;border-radius:9px;font-size:12px;color:#333;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
            <span>🧾 Notas: <strong>${nNotas}</strong></span>
            <span>📄 Cotiz.: <strong>${nCots}</strong></span>
            <span>📦 Productos: <strong>${nProds}</strong></span>
            <span>👥 Clientes: <strong>${nClientes}</strong></span>
            <span>💸 Gastos: <strong>${nGastos}</strong></span>
          </div>

          <button type="button" class="btn-cobrar" onclick="descargarRespaldoJSON()">
            ⬇️ Descargar Respaldo Completo (.json)
          </button>
        </div>
      </div>

      <div class="card">
        <div class="seccion-header" style="background:#e67e22">
          <span class="seccion-icon">📥</span>
          <span class="seccion-title">RESTAURAR COPIA DE SEGURIDAD</span>
        </div>
        <div class="seccion-body" style="gap:10px">
          <p style="font-size:12px;color:#555;line-height:1.45">
            Si cambiaste de teléfono o limpiaste el navegador, selecciona tu archivo <strong>.json</strong> guardado para recuperar toda tu información.
          </p>

          <label class="file-upload-label">
            📂 Seleccionar archivo de respaldo (.json)
            <input type="file" accept=".json,application/json" style="display:none" onchange="restaurarRespaldoJSON(this)" />
          </label>
        </div>
      </div>
    </div>
  `;
}

/* ─── CONFIGURACIÓN Y SUBIDA DE LOGO DESDE GALERÍA ─── */
function cargarConfigEnFormulario() {
  const cfg = leerStorage(KEYS.CONFIG, { nombre: '', mensaje: 'Gracias por su compra.', folioInicial: 1, logoUrl: '' });
  document.getElementById('configNombre').value = cfg.nombre || '';
  document.getElementById('configMensaje').value = cfg.mensaje || '';
  document.getElementById('configFolio').value = cfg.folioInicial || 1;
  document.getElementById('configLogoUrl').value = cfg.logoUrl || '';
  actualizarPreviewLogoConfig(cfg.logoUrl || '');
}

function actualizarPreviewLogoConfig(src) {
  const wrap = document.getElementById('configLogoPreviewWrap');
  const img = document.getElementById('configLogoPreviewImg');
  if (src && src.trim()) {
    img.src = src.trim();
    wrap.style.display = 'flex';
  } else {
    img.src = '';
    wrap.style.display = 'none';
  }
}

function procesarLogoDesdeGaleria(inputEl) {
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(ev) {
    const img = new Image();
    img.onload = function() {
      const maxAncho = 360;
      const escala = img.width > maxAncho ? (maxAncho / img.width) : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * escala);
      canvas.height = Math.round(img.height * escala);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const esPng = file.type === 'image/png';
      const dataUrl = esPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.82);

      document.getElementById('configLogoUrl').value = dataUrl;
      actualizarPreviewLogoConfig(dataUrl);
      mostrarToast('🖼️ Logo cargado. Toca "Guardar Configuración"');
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function quitarLogoConfig() {
  document.getElementById('configLogoUrl').value = '';
  const fileInput = document.getElementById('configLogoFile');
  if (fileInput) fileInput.value = '';
  actualizarPreviewLogoConfig('');
}

function guardarConfig() {
  const cfg = {
    nombre: document.getElementById('configNombre').value.trim(),
    mensaje: document.getElementById('configMensaje').value.trim() || 'Gracias por su compra.',
    folioInicial: parseInt(document.getElementById('configFolio').value, 10) || 1,
    logoUrl: document.getElementById('configLogoUrl').value.trim(),
  };
  guardarStorage(KEYS.CONFIG, cfg);
  aplicarConfigVisual();
  mostrarToast('⚙️ Configuración guardada');
}

async function confirmarReinicioTotal() {
  if (!confirm('¿Estás seguro de borrar TODAS las notas, cotizaciones, inventario, clientes y gastos de este dispositivo?')) return;
  await NotaDB.clearAll();
  location.reload();
}

/* ═══════════════════════════════════════════════════════
   CONEXIÓN SUPABASE (LOGIN, ROLES Y SINCRONIZACIÓN REALTIME)
   ═══════════════════════════════════════════════════════ */
const SUPABASE_URL = 'https://oddxdctmyijzzrwlfqey.supabase.co';
const SUPABASE_KEY = 'sb_publishable_p7mkkl0cG6ocVbiTHVMxfQ_PXfGMvXg';

const supabaseClient = window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY)
  : null;

let usuarioActual = null;
let rolActual = 'empleado';

function refrescarFolioSiNotaVacia() {
  const estaVacia =
    !estado.cobrada &&
    !estado.cancelada &&
    !estado.esCotizacion &&
    estado.productos.length === 1 &&
    !estado.productos[0].nombre.trim() &&
    !(parseFloat(estado.productos[0].precioUnitario) > 0);

  if (estaVacia) {
    estado.numero = siguienteFolioDisponible();
    actualizarUIEstadoNota();
    guardarBorrador();
  }

  const vrBadge = document.getElementById('vrFolioBadge');
  if (vrBadge) vrBadge.textContent = 'No. ' + formatoFolio(siguienteFolioDisponible());
}

async function iniciarSesionSupabase() {
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const errEl = document.getElementById('loginError');
  const btn = document.getElementById('btnIniciarSesion');

  errEl.style.display = 'none';
  if (!email || !password) {
    errEl.textContent = 'Ingresa tu correo y contraseña.';
    errEl.style.display = 'block';
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Entrando...';

  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });

  btn.disabled = false;
  btn.textContent = 'Entrar';

  if (error) {
    errEl.textContent = 'Correo o contraseña incorrectos.';
    errEl.style.display = 'block';
    return;
  }

  await activarSesion(data.user);
}

async function cerrarSesionSupabase() {
  if (!supabaseClient) return;
  await supabaseClient.auth.signOut();
  location.reload();
}

async function activarSesion(user) {
  usuarioActual = user;
  const loginScreen = document.getElementById('loginScreen');
  if (loginScreen) loginScreen.style.display = 'none';

  try {
    const { data: perfil } = await supabaseClient
      .from('perfiles')
      .select('rol, nombre')
      .eq('id', user.id)
      .single();

    if (perfil && perfil.rol) {
      rolActual = perfil.rol;
    } else if (user.id === 'c52a986b-fbb8-4ac2-9bd2-85a9d9d07f54') {
      rolActual = 'admin';
    }
  } catch (e) {
    if (user.id === 'c52a986b-fbb8-4ac2-9bd2-85a9d9d07f54') rolActual = 'admin';
  }

  aplicarPermisosRol();
  await sincronizarDesdeNube();
  suscribirTiempoReal();
  mostrarToast(`✅ Conectado como ${rolActual.toUpperCase()}`);
}

function aplicarPermisosRol() {
  const esAdmin = rolActual === 'admin';
  const botonesAdmin = ['gastos', 'reportes', 'config'];
  document.querySelectorAll('.menu-opcion').forEach(btn => {
    const onclickTxt = btn.getAttribute('onclick') || '';
    if (botonesAdmin.some(v => onclickTxt.includes(`'${v}'`))) {
      btn.style.display = esAdmin ? 'flex' : 'none';
    }
  });
}

async function sincronizarDesdeNube() {
  if (!supabaseClient) return;
  const { data, error } = await supabaseClient.from('negocio_kv').select('key, valor');
  if (error || !data) return;

  data.forEach(row => {
    if (row.key && row.valor !== undefined) {
      NotaDB.set(row.key, row.valor);
    }
  });

  aplicarConfigVisual();
  actualizarBadgesPendientes();
  refrescarFolioSiNotaVacia();
}

async function subirClaveANube(key, valor) {
  if (!supabaseClient || !usuarioActual) return;
  try {
    await supabaseClient.from('negocio_kv').upsert({
      key,
      valor,
      actualizado_por: usuarioActual.email || '',
      actualizado_en: new Date().toISOString()
    });
  } catch (e) {}
}

const _guardarStorageOriginal = guardarStorage;
guardarStorage = function(key, valor) {
  _guardarStorageOriginal(key, valor);
  if (key !== KEYS.BORRADOR) {
    subirClaveANube(key, valor);
  }
};

function suscribirTiempoReal() {
  if (!supabaseClient) return;
  supabaseClient
    .channel('cambios_negocio')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'negocio_kv' }, payload => {
      if (payload.new && payload.new.key) {
        _guardarStorageOriginal(payload.new.key, payload.new.valor);
        aplicarConfigVisual();
        actualizarBadgesPendientes();
        refrescarFolioSiNotaVacia();
        if (document.getElementById('vistaHistorial').style.display === 'flex') renderHistorialLista();
        if (document.getElementById('vistaInventario').style.display === 'flex') renderInventarioLista();
        if (document.getElementById('vistaGastos').style.display === 'flex') renderGastosVista();
      }
    })
    .subscribe();
}

document.addEventListener('DOMContentLoaded', async () => {
  if (!supabaseClient) return;
  const { data } = await supabaseClient.auth.getSession();
  if (data && data.session && data.session.user) {
    await activarSesion(data.session.user);
  } else {
    const loginScreen = document.getElementById('loginScreen');
    if (loginScreen) loginScreen.style.display = 'flex';
  }
});

/* ═══════════════════════════════════════════════════════
   GESTIÓN DE CUENTA Y CONTRASEÑAS (CONFIGURACIÓN)
   ═══════════════════════════════════════════════════════ */
const _cargarConfigOriginal = cargarConfigEnFormulario;
cargarConfigEnFormulario = function() {
  _cargarConfigOriginal();
  const emailEl = document.getElementById('cfgUsuarioEmail');
  const rolEl = document.getElementById('cfgUsuarioRol');
  if (emailEl) emailEl.textContent = usuarioActual?.email || 'No conectado';
  if (rolEl) rolEl.textContent = (rolActual || 'empleado').toUpperCase();
  const passEl = document.getElementById('cfgNuevaPassword');
  if (passEl) passEl.value = '';
  const resetEl = document.getElementById('cfgCorreoReset');
  if (resetEl) resetEl.value = '';
};

async function cambiarMiPasswordSupabase() {
  if (!supabaseClient || !usuarioActual) {
    mostrarToast('⚠️ Inicia sesión primero');
    return;
  }
  const passEl = document.getElementById('cfgNuevaPassword');
  const nueva = (passEl?.value || '').trim();
  if (nueva.length < 6) {
    mostrarToast('⚠️ La contraseña debe tener al menos 6 caracteres');
    return;
  }
  const { error } = await supabaseClient.auth.updateUser({ password: nueva });
  if (error) {
    mostrarToast('⚠️ Error al actualizar: ' + error.message);
    return;
  }
  passEl.value = '';
  mostrarToast('✅ Contraseña actualizada correctamente');
}

async function enviarCorreoResetPassword() {
  if (!supabaseClient) {
    mostrarToast('⚠️ No hay conexión con Supabase');
    return;
  }
  const emailEl = document.getElementById('cfgCorreoReset');
  const email = (emailEl?.value || '').trim();
  if (!email) {
    mostrarToast('⚠️ Escribe el correo del usuario');
    return;
  }
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email);
  if (error) {
    mostrarToast('⚠️ Error al enviar: ' + error.message);
    return;
  }
  emailEl.value = '';
  mostrarToast(`📧 Enlace de recuperación enviado a ${email}`);
}

/* ═══════════════════════════════════════════════════════
   MODO VENTA RÁPIDA (POS) — CONECTADO A TU INDEX.HTML
   ═══════════════════════════════════════════════════════ */
let vrCarrito = [];
let vrMetodoPago = 'efectivo';

function abrirVentaRapida() {
  if (typeof cerrarMenu === 'function') cerrarMenu();
  const vista = document.getElementById('vistaVentaRapida');
  if (!vista) return;

  const folioBadge = document.getElementById('vrFolioBadge');
  if (folioBadge) folioBadge.textContent = 'No. ' + formatoFolio(siguienteFolioDisponible());

  const buscar = document.getElementById('vrBuscarInput');
  if (buscar) {
    buscar.value = '';
    buscar.oninput = vrRenderGridProductos;
  }

  const codInput = document.getElementById('vrCodigoInput');
  if (codInput) {
    codInput.value = '';
    codInput.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        vrAgregarPorCodigo();
      }
    };
  }

  const btnCod = document.getElementById('btnVrAgregarCodigo');
  if (btnCod) btnCod.onclick = vrAgregarPorCodigo;

  const descInput = document.getElementById('vrDescuentoInput');
  if (descInput) descInput.oninput = vrRenderCarrito;

  const pagoConInput = document.getElementById('vrPagoConInput');
  if (pagoConInput) pagoConInput.oninput = vrActualizarCambio;

  vrSetMetodoPago(vrMetodoPago);
  vrRenderGridProductos();
  vrRenderCarrito();
  vista.style.display = 'flex';
}

function cerrarVentaRapida() {
  const vista = document.getElementById('vistaVentaRapida');
  if (vista) vista.style.display = 'none';
}

function vrRenderGridProductos() {
  const cont = document.getElementById('vrGridProductos');
  if (!cont) return;
  const q = (document.getElementById('vrBuscarInput')?.value || '').trim().toLowerCase();
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const filtrados = q
    ? catalogo.filter(c =>
        (c.nombre || '').toLowerCase().includes(q) ||
        (c.codigo || '').toLowerCase().includes(q)
      )
    : catalogo;

  if (!filtrados.length) {
    cont.innerHTML = `<div class="empty-state" style="grid-column:1/-1">No hay productos que coincidan.</div>`;
    return;
  }

  cont.innerHTML = filtrados.map(c => `
    <button type="button" class="pos-prod-btn" onclick="vrAgregarProducto('${c.id}')">
      <div class="pos-prod-nombre">${escaparHTML(c.nombre)}</div>
      <div class="pos-prod-meta">
        <span class="pos-prod-precio">${formatoMoneda(c.precioUnitario)}</span>
        <span class="pos-prod-stock">Stock: ${c.stock ?? 0}</span>
      </div>
    </button>
  `).join('');
}

function vrAgregarPorCodigo() {
  const input = document.getElementById('vrCodigoInput');
  if (!input) return;
  const raw = input.value.trim();
  if (!raw) return;
  const q = raw.toLowerCase();
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const prod = catalogo.find(c => (c.codigo || '').trim().toLowerCase() === q) ||
               catalogo.find(c => (c.nombre || '').trim().toLowerCase() === q);

  if (prod) {
    vrAgregarProducto(prod.id);
    mostrarToast(`🔫 +1 ${prod.nombre}`);
  } else {
    mostrarToast(`⚠️ Clave "${raw}" no registrada en el inventario`);
  }
  input.value = '';
  input.focus();
}

function vrAgregarProducto(id) {
  const catalogo = leerStorage(KEYS.CATALOGO, []);
  const prod = catalogo.find(c => c.id === id);
  if (!prod) return;

  const existente = vrCarrito.find(p => p.id === id);
  if (existente) {
    existente.cantidad += 1;
  } else {
    vrCarrito.push({
      id: prod.id,
      codigo: prod.codigo || '',
      nombre: prod.nombre,
      precioUnitario: parseFloat(prod.precioUnitario) || 0,
      cantidad: 1,
    });
  }
  vrRenderCarrito();
}

function vrCambiarCantidad(idx, delta) {
  if (!vrCarrito[idx]) return;
  vrCarrito[idx].cantidad += delta;
  if (vrCarrito[idx].cantidad <= 0) vrCarrito.splice(idx, 1);
  vrRenderCarrito();
}

function vrLimpiarCarrito() {
  vrCarrito = [];
  const descEl = document.getElementById('vrDescuentoInput');
  if (descEl) descEl.value = '';
  const pagoEl = document.getElementById('vrPagoConInput');
  if (pagoEl) pagoEl.value = '';
  vrRenderCarrito();
}

function vrObtenerTotales() {
  const subtotal = vrCarrito.reduce((s, p) => s + (p.cantidad * p.precioUnitario), 0);
  const descuento = Math.max(0, parseFloat(document.getElementById('vrDescuentoInput')?.value) || 0);
  const total = Math.max(0, subtotal - descuento);
  return { subtotal, descuento, total };
}

function vrRenderCarrito() {
  const lista = document.getElementById('vrCarritoLista');
  const subEl = document.getElementById('vrSubtotal');
  const totEl = document.getElementById('vrTotal');
  if (!lista) return;

  const { subtotal, total } = vrObtenerTotales();
  if (subEl) subEl.textContent = formatoMoneda(subtotal);
  if (totEl) totEl.textContent = formatoMoneda(total);

  if (!vrCarrito.length) {
    lista.innerHTML = `<div class="vr-carrito-vacio">Toca un producto o escanea un código para agregarlo aquí.</div>`;
    vrActualizarCambio();
    return;
  }

  lista.innerHTML = vrCarrito.map((p, i) => `
    <div class="pos-item-row">
      <div style="flex:1">
        <strong>${escaparHTML(p.nombre)}</strong><br/>
        <span style="color:#666">${formatoMoneda(p.precioUnitario)} c/u</span>
      </div>
      <div style="display:flex;align-items:center;gap:6px">
        <button type="button" class="pos-qty-btn" onclick="vrCambiarCantidad(${i}, -1)">-</button>
        <strong>${p.cantidad}</strong>
        <button type="button" class="pos-qty-btn" onclick="vrCambiarCantidad(${i}, 1)">+</button>
      </div>
      <strong style="min-width:60px;text-align:right">${formatoMoneda(p.cantidad * p.precioUnitario)}</strong>
    </div>
  `).join('');

  vrActualizarCambio();
}

function vrSetMetodoPago(m) {
  vrMetodoPago = m;
  const bEf = document.getElementById('vrBtnEfectivo');
  const bTr = document.getElementById('vrBtnTransferencia');
  const bTa = document.getElementById('vrBtnTarjeta');
  if (bEf) bEf.classList.toggle('active', m === 'efectivo');
  if (bTr) bTr.classList.toggle('active', m === 'transferencia');
  if (bTa) bTa.classList.toggle('active', m === 'tarjeta');

  const cambioBox = document.getElementById('vrCambioBox');
  if (cambioBox) cambioBox.style.display = m === 'efectivo' ? 'block' : 'none';
}

function vrSetPagoCon(monto) {
  const input = document.getElementById('vrPagoConInput');
  if (input) {
    input.value = monto;
    vrActualizarCambio();
  }
}

function vrSetPagoExacto() {
  const { total } = vrObtenerTotales();
  vrSetPagoCon(total.toFixed(2));
}

function vrActualizarCambio() {
  const resEl = document.getElementById('vrCambioResultado');
  if (!resEl) return;
  const { total } = vrObtenerTotales();
  const pagoCon = parseFloat(document.getElementById('vrPagoConInput')?.value) || 0;
  if (pagoCon <= 0) {
    resEl.textContent = 'CAMBIO: $0.00';
    resEl.style.color = '#2B3A8F';
    return;
  }
  const cambio = pagoCon - total;
  if (cambio >= 0) {
    resEl.textContent = `CAMBIO: ${formatoMoneda(cambio)}`;
    resEl.style.color = '#27ae60';
  } else {
    resEl.textContent = `FALTAN: ${formatoMoneda(Math.abs(cambio))}`;
    resEl.style.color = '#e74c3c';
  }
}

function vrCobrarEImprimir() {
  if (!vrCarrito.length) {
    mostrarToast('⚠️ Agrega al menos un producto');
    return;
  }
  const { total, descuento } = vrObtenerTotales();
  const nota = {
    id: generarId(),
    numero: siguienteFolioDisponible(),
    esCotizacion: false,
    cliente: {
      nombre: 'Público en general',
      telefono: '',
      vendedor: usuarioActual?.email || '',
      direccion: '',
      email: '',
      fecha: hoyISO(),
    },
    productos: vrCarrito.map(p => ({ ...p })),
    ivaActivo: false,
    datosFactura: { rfc: '', cp: '', regimen: '' },
    facturada: false,
    metodoPago: vrMetodoPago,
    anticipo: total.toFixed(2),
    abonos: [{ fecha: hoyISO(), monto: total, metodo: vrMetodoPago }],
    observaciones: descuento > 0 ? `Venta rápida (Descuento: ${formatoMoneda(descuento)})` : 'Venta rápida',
    cobrada: true,
    cancelada: false,
    fechaCobro: hoyISO(),
    stockDescontado: true,
    actualizadoEn: new Date().toISOString(),
  };

  descontarInventarioPorNota(nota.productos);
  const historial = leerStorage(KEYS.NOTAS, []);
  historial.unshift(nota);
  guardarStorage(KEYS.NOTAS, historial);
  actualizarBadgesPendientes();

  mostrarToast(`✅ Venta rápida #${formatoFolio(nota.numero)} cobrada`);
  imprimirTicket58mm(nota);
  vrLimpiarCarrito();
  const folioBadge = document.getElementById('vrFolioBadge');
  if (folioBadge) folioBadge.textContent = 'No. ' + formatoFolio(siguienteFolioDisponible());
  vrRenderGridProductos();
}

function vrPasarANotaCompleta() {
  if (!vrCarrito.length) {
    cerrarVentaRapida();
    return;
  }
  if (estado.cobrada || estado.cancelada) {
    accionNuevaNota(true);
  }
  estado.productos = vrCarrito.map(p => ({ ...p }));
  estado.metodoPago = vrMetodoPago;
  actualizarUIEstadoNota();
  renderProductos();
  recalcularTotales();
  guardarBorrador();
  vrLimpiarCarrito();
  cerrarVentaRapida();
  mostrarToast('↗ Productos pasados a la nota completa');
}
