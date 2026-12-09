# Ecosistema OLO · Gestión de Comercio Exterior
## Documento maestro para la feria de IA

> **Qué es este documento**
> Reúne, en un solo lugar, (1) el análisis funcional completo del sistema, (2) los problemas que resuelve y las mejoras que aporta, (3) el marco para explicar cómo se complementa con tus otros sistemas, (4) un guion listo para presentar en la feria y (5) prompts descriptivos para generar las imágenes de cada parte.
>
> **Antes de imprimir o exponer:** en la sección 13 hay bloques entre `[corchetes]`. Corresponden a los nombres y alcances de tus otros sistemas. Complétalos con la información real; no inventes capacidades que no existan.

---

## Índice

1. [Resumen ejecutivo](#1-resumen-ejecutivo)
2. [El problema que ataca](#2-el-problema-que-ataca)
3. [La solución en una frase](#3-la-solución-en-una-frase)
4. [Mapa funcional del sistema](#4-mapa-funcional-del-sistema)
5. [Los módulos en detalle](#5-los-módulos-en-detalle)
6. [La capa de integración con Raga](#6-la-capa-de-integración-con-raga)
7. [Automatizaciones y reglas de negocio](#7-automatizaciones-y-reglas-de-negocio)
8. [Indicadores y analítica](#8-indicadores-y-analítica)
9. [Seguridad, permisos y auditoría](#9-seguridad-permisos-y-auditoría)
10. [Problemas que resuelve](#10-problemas-que-resuelve)
11. [Mejoras que aporta](#11-mejoras-que-aporta)
12. [Cómo medir el impacto](#12-cómo-medir-el-impacto)
13. [El ecosistema: cómo se complementa con tus otros sistemas](#13-el-ecosistema-cómo-se-complementa-con-tus-otros-sistemas)
14. [Guion de presentación para la feria](#14-guion-de-presentación-para-la-feria)
15. [Prompts de imágenes por sección](#15-prompts-de-imágenes-por-sección)
16. [Checklist de la feria](#16-checklist-de-la-feria)
17. [Glosario operativo](#17-glosario-operativo)
18. [Anexo: inventario técnico](#18-anexo-inventario-técnico)

---

## 1. Resumen ejecutivo

**Nombre visible del sistema:** Gestión de Comercio Exterior (OLO)
**Categoría:** Centro de control operativo para comercio exterior y logística internacional.
**Usuario principal:** equipos de documentación, tráfico, agentes de carga y coordinación de importaciones/exportaciones que trabajan con órdenes de compra (PO) y embarques.

No es un ERP ni un tablero decorativo. Es una **capa operativa** que se sienta encima de la fuente de verdad (Raga / Next), ordena el trabajo diario en un tablero tipo kanban, convierte cada cambio delicado en una **solicitud con aprobación**, sincroniza datos reales de embarque y deja **evidencia auditable** de todo lo que pasó.

### Las cinco ideas que resumen el valor

| Idea | Qué significa en la práctica |
|---|---|
| **Una sola verdad** | Raga/Next sigue siendo el dueño de la PO. El sistema nunca inventa datos: lee, valida y escribe de vuelta solo cuando corresponde. |
| **Nada se cambia a ciegas** | ETD Inicial, Carga Lista, Incoterm, Etapa y Fechas de PO pasan por un circuito de solicitud → revalidación → aprobación → escritura → verificación. |
| **El operador ve lo que importa** | Kanban por etapa, bandeja de documentos, control de fechas, TLC, BL y contenedor, todo en un mismo lugar. |
| **El sistema avisa, no espera** | Recordatorios automáticos de solicitudes atrasadas, sincronizaciones periódicas con Raga y alertas de documentos faltantes. |
| **Todo queda registrado** | Historial por expediente, bitácora de cambios de BL, eventos por solicitud y un log completo de cada llamada a Raga, visible solo para administradores. |

---

## 2. El problema que ataca

En comercio exterior, la operación vive en el cruce de cinco realidades que casi nunca están sincronizadas:

1. **La orden de compra cambia todo el tiempo.** El proveedor mueve el ETD, la carga lista se adelanta o se atrasa, el incoterm se renegocia y la etapa del embarque avanza sin que todos se enteren.
2. **La evidencia está dispersa.** Facturas en correos, packing list en carpetas, BL en el chat del agente, números de contenedor en una hoja de Excel.
3. **El dato crítico llega tarde.** El BL aparece cuando el barco ya salió; el contenedor se conoce después de la reserva; el CO del TLC llega cuando el arribo está encima.
4. **Nadie sabe quién cambió qué.** Cuando una fecha no cuadra, se pierden horas reconstruyendo la conversación.
5. **Los indicadores se arman a mano.** El reporte de tiempos, la proyección de llegadas y el control de fechas se consolidan en Excel, con versiones distintas por persona.

**Consecuencias típicas:** retrabajo, PO que se libera tarde, documentación incompleta al momento de facturar, pérdida de beneficios del TLC por un CO que no llegó a tiempo, discusiones internas sin evidencia y un tablero de indicadores que nadie confía.

---

## 3. La solución en una frase

> **Un centro de control que convierte la operación de comercio exterior en un flujo visible, aprobado, sincronizado y auditable, sin reemplazar el sistema que ya usa la empresa.**

La decisión de diseño más importante: **el sistema no compite con Raga, lo gobierna operativamente.** Raga sigue siendo la fuente de verdad de la PO; este sistema es donde el equipo trabaja, aprueba, controla y mide.

---

## 4. Mapa funcional del sistema

El menú está organizado en tres grandes bloques operativos + Configuración:

```
GESTIÓN DE COMERCIO EXTERIOR
│
├── EXPEDIENTES  (la operación diaria del embarque)
│   ├── Dashboard
│   ├── Gestión Dropship        → tablero kanban
│   ├── Gestión ZF              → tablero kanban
│   ├── Lista de Expedientes
│   ├── Reporte de Expedientes
│   ├── Carga CAA               → carga masiva de documentos + PO
│   ├── Bandeja                 → documentos que aún no son expediente
│   ├── Repositorio Docs        → archivo histórico consultable
│   └── Facturas
│
├── ORDERS  (todo lo que cambia en la orden de compra)
│   ├── Cambios de Órdenes
│   │   ├── Dashboard de Cambios
│   │   ├── Solicitar Cambio ETD Inicial
│   │   ├── Solicitar Cambios Carga Lista
│   │   ├── Solicitar Cambio Incoterm
│   │   ├── Aprobaciones Pendientes
│   │   └── Historial de Solicitudes
│   ├── Cambios de Etapa PO
│   │   ├── Mover de Etapa PO
│   │   ├── Aprobaciones de Etapa
│   │   └── Historial de Etapas
│   ├── PO sin Tracking
│   │   ├── Dashboard PO sin Tracking
│   │   ├── Cargar Fechas PO sin Tracking
│   │   ├── Aprobaciones PO sin Tracking
│   │   └── Historial PO sin Tracking
│   ├── Agentes de Carga
│   │   ├── Dashboard BL y Contenedor
│   │   ├── Cargar BL y Contenedor
│   │   └── Historial BL y Contenedor
│   └── Análisis de Carga
│       ├── Asignación Agentes de Carga
│       ├── Proyección de Carga
│       ├── Control de Fechas NEXT
│       └── Control TLC
│
├── HERRAMIENTAS
│   └── Comparador de Documentos   → factura proveedor vs PO
│
└── CONFIGURACIÓN
    ├── Usuarios
    ├── General
    ├── Rutas logísticas
    ├── Notificaciones
    ├── Datos
    └── Roles y Matriz de Permisos
```

**Tecnología (para la conversación técnica, no para el pitch):** aplicación web React 19 + TypeScript + Tailwind, backend Supabase (autenticación, base de datos con Row Level Security, almacenamiento de archivos y funciones Edge), integraciones externas ejecutadas siempre del lado del servidor.

---

## 5. Los módulos en detalle

### 5.1 Expedientes · el día a día del embarque

#### Dashboard
**Qué hace:** resume el estado actual de los expedientes por etapa, por módulo (general, Dropship, ZF) y por periodo. Incluye comparativos, documentos pendientes, tiempos promedio por estado y análisis del periodo.
**Problema que resuelve:** cada área llevaba su propio conteo; nadie tenía una foto única del estado de la operación.
**Mejora:** una sola lectura del negocio, segmentable por módulo y periodo, con detalle al hacer clic en cada indicador.

#### Gestión Dropship y Gestión ZF (tablero kanban)
**Qué hace:** muestra cada expediente como una tarjeta que se mueve entre etapas del proceso. Permite abrir el detalle, ver historial, ver documentos, editar datos, subir archivos y devolver un ticket a documentación.
**Problema que resuelve:** el seguimiento se hacía por correo y memoria; los tickets se perdían entre estados.
**Mejora:**
- Flujo visual con reglas: en Dropship el avance es **uno a uno y sin retrocesos**, con excepciones controladas.
- Para pasar de "No Asignado" a "Asignado" el sistema **exige BL cargado y al menos un documento** (con excepción para carga terrestre).
- Cada cambio de estado registra tiempo por etapa, historial y correo de aviso.
- Recarga silenciosa: la pantalla se actualiza sin bloquear al usuario.

#### Lista de Expedientes
**Qué hace:** vista tabular con filtros, campos configurables, detalle e historial.
**Problema que resuelve:** el kanban es ideal para operar, pero no para auditar o buscar un caso puntual.
**Mejora:** misma data, otra lectura; se puede revisar en bloque sin perder el detalle.

#### Reporte de Expedientes
**Qué hace:** reportes de atrasos, ciclo, ruta e historial de tiquetes.
**Problema que resuelve:** los reportes se armaban en Excel cada semana.
**Mejora:** reportes reproducibles, con los mismos criterios cada vez.

#### Carga CAA
**Qué hace:** carga masiva de documentos asociados a una o varias PO. Al guardar, notifica al responsable de la ruta y dispara la sincronización de etapa y ETD de esas filas.
**Problema que resuelve:** la documentación llegaba por correo y había que transcribirla.
**Mejora:** carga guiada, notificación automática por ruta y sincronización inmediata con la fuente.

#### Bandeja
**Qué hace:** recibe y ordena los documentos que todavía no son un expediente formal. Desde ahí se consolidan en tickets.
**Problema que resuelve:** documentos "huérfanos" que nadie sabía si ya se habían procesado.
**Mejora:** estado explícito de cada documento y paso claro hacia el expediente.

#### Repositorio de Documentación y Facturas
**Qué hace:** archivo consultable con búsqueda, filtros y descarga.
**Problema que resuelve:** la evidencia se perdía en carpetas y correos.
**Mejora:** repositorio único, con nombre de archivo legible y búsqueda por número de factura.

---

### 5.2 Orders · el gobierno del cambio

Esta es la parte más distintiva del sistema. Todo cambio sensible sigue el mismo patrón:

```
Solicitud (PENDING)
   ↓  se revalida contra Raga que el dato siga igual
Aprobación autorizada
   ↓  se escribe en Raga (una petición por campo)
Verificación / reintento controlado
   ↓
Estado final + evento + notificación + log
```

#### Cambio de ETD Inicial
**Qué hace:** el usuario busca la PO, ve el ETD vigente, propone uno nuevo con motivo y crea la solicitud. Un aprobador la revisa; al aprobar, el sistema **relee la PO**, confirma que el ETD no cambió desde que se creó la solicitud, escribe el nuevo valor y solo entonces la marca aprobada.
**Problema que resuelve:** fechas cambiadas sin control, sin motivo y sin rastro.
**Mejora:**
- Revalidación antes de escribir (evita pisar un cambio hecho por otro).
- Si Raga falla, la solicitud **no** se marca aprobada: queda con el error documentado.
- Protección contra doble aprobación concurrente.
- Entorno QA separado, visible solo para el perfil autorizado.

#### Cambios de Carga Lista e Incoterm
**Qué hace:** permite solicitar uno o varios campos en una misma solicitud. Se revalida cada valor y se envía **un PUT por campo**, porque la API de la fuente interpreta los valores y un dato inválido puede tumbar la petición completa.
**Problema que resuelve:** cambios de fecha de carga y de incoterm que se hacían directo en la fuente, sin justificación ni control.
**Mejora:**
- Catálogo de incoterms con descripción para elegir bien.
- Envío campo por campo: si un dato falla, se informa exactamente cuál y cuáles sí se aplicaron.
- Los campos que ya tienen el valor pedido no se reenvían.
- Un dato con contrato pendiente (por ejemplo un flag booleano que la API no acepta) se omite y se informa, en lugar de romper todo.

#### Cambios de Etapa PO
**Qué hace:** mueve la PO de etapa (kanban) en la fuente. El módulo detecta la etapa actual leyendo la propia PO. La aprobación escribe y luego **relee para verificar que la etapa cambió de verdad**.
**Problema que resuelve:** la API puede responder "200 OK" sin aplicar el cambio; el operador creía que había movido la etapa y no era así.
**Mejora:**
- Verificación real post-escritura, con reintentos por distintas rutas de API.
- Si la etapa no cambió, la solicitud queda pendiente con el detalle de los intentos.
- Si la fuente ya está en la etapa destino, se aprueba sin escribir de nuevo.

#### PO sin Tracking · Cambio de fechas
**Qué hace:** permite modificar cualquier fecha de la orden (Carga Lista Teórica y Variable, ETD inicial, ETD, ATD, ETA inicial, ETA variable, ATA), una o varias a la vez.
**Problema que resuelve:** POs sin seguimiento quedaban con fechas desactualizadas y nadie las corregía.
**Mejora:**
- Catálogo fijo de fechas con nombres claros para el usuario (el nombre técnico queda en el código).
- Si la PO no trae una columna, se puede cargar igual.
- La ruta logística y datos que no son fechas quedan reservados a administradores.
- Revalidación de cada fecha antes de escribir.

#### BL y Contenedor · Agentes de Carga
**Qué hace:** un portal acotado donde el agente de carga (o el cliente) completa el número de BL y de contenedor de una PO. Actualiza la fuente y sincroniza el ticket local, dejando bitácora.
**Problema que resuelve:** el BL y el contenedor llegaban por correo o WhatsApp y había que transcribirlos a mano en dos lugares.
**Mejora:**
- Interfaz mínima y enfocada, pensada para un usuario externo.
- Dashboard de actividad, historial completo y exportación.
- Estados de resultado: Aplicado, Parcial, Error.
- El rol Cliente **solo** ve este módulo.

#### Asignación de Agentes de Carga
**Qué hace:** lee el Excel de POs Activas y construye la matriz **Proveedor de Servicio × País Destino**, con montos, tipos de contenedor y filtros por periodo de asignación. Guarda la carga por mes y permite comparar contra el mes anterior.
**Problema que resuelve:** la asignación de carga se analizaba en hojas sueltas y no había comparación confiable entre meses.
**Mejora:**
- Detección automática del país por puerto de arribo y por ruta logística.
- Comparativo mes a mes: altas, bajas y movimientos por proveedor y país.
- Persistencia por periodo, sin perder meses anteriores.

#### Proyección de Carga
**Qué hace:** estima la semana de llegada de cada PO según su etapa:
- **Producción** → Carga Lista Variable + 15 días + tránsito según región de origen.
- **Booking** → ETD Variable (o Inicial si falta) + tránsito.
- **En tránsito** → ETA.
El tránsito se define por el puerto de embarque: Asia 65 días, Miami 15, Colombia 15, Brasil 25, Europa 30, otros 30.
**Problema que resuelve:** no había una vista prospectiva; solo se miraba el pasado.
**Mejora:**
- Matriz etapa × semana ISO, con detalle al hacer clic.
- Detecta el puerto de embarque incluso cuando el encabezado del Excel viene mal.
- Advierte cuando usó un respaldo (por ejemplo, Carga Lista Teórica en lugar de Variable).

#### Control de Fechas NEXT
**Qué hace:** lee la exportación de POs Activas y reproduce el control de fechas:
1. POs con contenedor y naviera a las que les falta alguna fecha ETD/ETA.
2. ETD Variable vencido.
3. ETA Variable vencida.
4. Fechas que no corresponden a la etapa (reglas por etapa: Producción, Booking, En Tránsito, Puerto, Almacén Fiscal, Recibiendo CDI).
5. ATA anterior a ATD (arribo antes del zarpe).
**Problema que resuelve:** el control se hacía a mano en Excel, con criterios que variaban según quién lo armaba.
**Mejora:**
- Reglas explícitas y repetibles, con fecha de corte y exclusiones configurables.
- Exportación a Excel con hojas separadas por hallazgo y una hoja de resumen.
- Resumen en texto listo para enviar por correo.

#### Control TLC
**Qué hace:** identifica las POs que aplican TLC (según el check en la fuente), las cruza con el tablero de Dropship y las separa entre las que ya tienen factura + BL y las que no. Registra si el CO llegó y su fecha, y evalúa si llegó **al menos 7 días antes del ATA**.
**Problema que resuelve:** el beneficio del TLC se perdía por un CO que llegaba tarde o que nadie estaba siguiendo.
**Mejora:**
- Semáforo de documentación y de oportunidad del CO frente al arribo real.
- Reporte histórico de POs que ya salieron del tablero.
- Aviso automático cada 3 días, solo al responsable del control.
- Caché local de la última consulta para abrir el módulo sin esperar.

---

### 5.3 Herramientas

#### Comparador de Documentos
**Qué hace:** compara la **factura del proveedor** contra el **PO**. Acepta Excel y PDF, permite elegir columnas manualmente y genera un reporte con:
- referencias que están en un documento y no en el otro,
- cantidades distintas,
- unidades distintas,
- precios distintos,
- referencias repetidas (comparadas línea por línea, sin eliminarlas).
**Problema que resuelve:** diferencias de precio o cantidad detectadas después de facturar, cuando corregir ya es caro.
**Mejora técnica destacable:** en PDF no "cuenta palabras por línea"; **reconstruye las columnas reales por coordenadas**, y usa la relación matemática `cantidad × precio = total` para identificar qué columna es qué. Eso permite leer facturas de proveedores distintos sin configurar cada formato. Exporta a Excel con resumen, hallazgos y comparación completa.

---

### 5.4 Configuración y gobierno

| Submódulo | Qué permite |
|---|---|
| **Usuarios** | Alta, edición, roles, departamento y estado. |
| **General** | Nombre de empresa, alertas de vencimiento, tiempos estimados por dificultad. |
| **Rutas logísticas** | Crear, editar, activar/desactivar rutas y asignar correos de notificación. Advierte si un correo no corresponde a un usuario registrado. |
| **Notificaciones** | Activar/desactivar avisos emergentes por usuario y modo "solo TLC". La campanita no se ve afectada. |
| **Datos** | Respaldo y limpieza. |
| **Roles y Matriz de Permisos** | Qué módulo ve cada rol, con reglas de negocio que no se pueden saltar. |

---

## 6. La capa de integración con Raga

Esta es la ventaja difícil de copiar. El navegador **nunca** conoce la URL ni el token de Raga. Todo pasa por funciones de backend que:

1. **Exigen sesión válida** del usuario.
2. **Leen la configuración del entorno** desde secretos del backend (QA o Producción).
3. **Llaman a Raga** y devuelven la respuesta junto con una **traza** de cada petición HTTP.
4. **Registran la traza** en una tabla de auditoría: método, URL, parámetros, cabeceras con credenciales ocultas, cuerpo enviado, código HTTP, respuesta y duración.
5. **Solo administradores** pueden leer ese historial, y la restricción está aplicada en la base de datos, no solo en la pantalla.

### Qué se registra y por qué importa

| Se registra | Para qué sirve |
|---|---|
| Cómo se hizo la llamada | Reproducir exactamente qué se envió cuando algo falla. |
| Qué respondió la API | Distinguir un error de negocio de un error técnico. |
| Duración | Detectar lentitud o timeouts. |
| Usuario, PO, solicitud | Saber quién hizo qué y sobre qué orden. |
| Entorno | Evitar confundir pruebas con producción. |

### Sincronizaciones automáticas

| Proceso | Frecuencia | Qué hace |
|---|---|---|
| Sincronización Dropship/ZF | Cada 6 horas (o 10 minutos si quedó pendiente) | Recorre tickets en etapas activas, consulta Raga y completa BL, contenedor y fechas reales. |
| Sincronización de bandeja | Cada 2 horas | Trae Etapa y ETD (inicial, o actual si no existe) de las filas de la bandeja. |
| Recordatorios de solicitudes | Revisión cada 15 minutos | Avisa a los aprobadores cuando una solicitud lleva más de 2 días sin resolverse, con máximo un recordatorio cada 24 horas. |
| Control TLC | Revisión cada 6 horas; aviso cada 3 días | Alerta al responsable por POs con TLC sin factura o sin BL. |

Ambas sincronizaciones trabajan **por lotes, con pausas**, y guardan el avance para retomar donde quedaron. Eso evita saturar la API y evita perder el trabajo si se cierra la pestaña.

---

## 7. Automatizaciones y reglas de negocio

Estas reglas están en el código, no en la memoria de una persona:

- **Avance controlado:** Dropship avanza una etapa a la vez, sin retrocesos salvo excepción explícita.
- **Asignación con evidencia:** no se puede asignar un ticket sin BL cargado y sin documentos (salvo carga terrestre).
- **Permisos que no se negocian por matriz:** el rol Cliente solo ve BL y Contenedor; Cliente Consulta es solo lectura; el módulo de Etapa PO es de un usuario puntual; el check de BL lo cambia el perfil Documentos; el check Terrestre lo marca un usuario específico.
- **Aprobación en dos pasos:** ningún cambio sensible se escribe en la fuente sin aprobación.
- **Revalidación antes de escribir:** si el dato cambió entre la solicitud y la aprobación, se bloquea y se pide revisión.
- **Escritura campo por campo:** un dato inválido no arrastra a los demás.
- **Verificación post-escritura:** en etapa, el éxito no se deduce del código HTTP; se relee la PO.
- **Anti-duplicados:** no se permite más de una solicitud pendiente para la misma PO, compañía, tipo y entorno.
- **Notificaciones con criterio:** los avisos emergentes se pueden silenciar por usuario; la campanita conserva todo el historial.

---

## 8. Indicadores y analítica

### KPIs operativos ya implementados

| Indicador | Qué mide | Regla |
|---|---|---|
| Duración mínima (Dropship) | Carga de documentos → llegada real a Liberación | Meta: menos de 3 días hábiles |
| Creación de expediente MCG | Carga de documentos → liberación | Meta: 2 días hábiles o menos |
| POs con solo factura | POs en etapa de documentación con factura y ningún otro documento | Cuenta POs, no filas |
| Documentación completa | POs con factura + BL + packing list | El contenedor no es requisito para "lista" |
| Tiempos por estado | Cuánto dura cada etapa | Fuente: tiempos por estado + historial |
| ETD → liberación / Liberado → ETA+15 | Hitos del ciclo | Por periodo y módulo |
| Cobertura de embarque | Tickets en alcance con/sin BL, contenedor y fechas | Porcentaje de completitud |

### Analítica de segundo nivel

- **Asignación de carga:** matriz proveedor × país, montos y comparativo mes a mes.
- **Proyección de llegadas:** etapa × semana ISO.
- **Control de fechas:** cinco familias de hallazgos, exportables.
- **TLC:** documentación, CO y oportunidad frente al ATA.
- **BL y contenedor:** volumen, tiempos, motivos, agentes y errores.
- **Comparador:** diferencias de precio, cantidad, unidad y referencias faltantes.

### Puertas de salida de datos

El sistema ya contempla dos formas de llevar la información afuera:
- **Power BI:** una función de API dedicada para consumo analítico.
- **Reportes por correo:** generación y cola de envío del reporte de Control de Fechas.

---

## 9. Seguridad, permisos y auditoría

### Autenticación y roles
- Inicio de sesión con autenticación gestionada y sesión validada en cada operación sensible.
- Nueve roles operativos: Administrador, Gestor Dropship, Gestor ZF, Bodega, Documentos, Expedientes, Solicitante, Cliente y Cliente Consulta.
- **Matriz de permisos** por rol y módulo, editable desde Configuración.

### Capas de protección

| Capa | Implementación |
|---|---|
| Interfaz | Oculta acciones no permitidas. |
| Lógica de negocio | Reglas duras que la matriz no puede saltarse. |
| API de backend | Verifica el token del usuario antes de hablar con la fuente. |
| Base de datos | Row Level Security: por ejemplo, solo administradores leen el log de Raga. |
| Secretos | El token de Raga vive en el backend; nunca en el navegador. |
| Auditoría | Historial por expediente, bitácora de BL, eventos por solicitud y log de llamadas a Raga. |

### Modo consulta
El rol **Cliente Consulta** recorre los módulos de Expedientes sin poder crear, editar, eliminar, aprobar ni subir archivos. La restricción se aplica en toda la interfaz, no en un botón aislado.

---

## 10. Problemas que resuelve

| Dolor | Cómo lo resuelve el sistema |
|---|---|
| Fechas de PO cambiadas sin control | Solicitud + aprobación + revalidación + escritura verificada. |
| No se sabe quién cambió qué | Historial por expediente, eventos por solicitud y log de llamadas. |
| Documentos dispersos | Bandeja, repositorio, carga CAA y adjuntos por expediente. |
| BL y contenedor transcritos a mano | Portal para agentes de carga que escribe en la fuente y sincroniza el ticket. |
| Tickets que se pierden entre etapas | Kanban con reglas de avance y tiempos por estado. |
| Reportes armados a mano | Control de fechas, proyección, asignación y KPIs reproducibles. |
| CO del TLC que llega tarde | Control con regla de 7 días antes del ATA y alertas periódicas. |
| Diferencias factura vs PO detectadas tarde | Comparador automático con reporte exportable. |
| La API "responde OK" pero no aplica el cambio | Verificación releyendo la PO y reintentos controlados. |
| Cada área tiene su propia versión de la verdad | Un solo tablero, una sola base, un solo criterio. |
| Usuarios externos ven demasiado | Rol Cliente acotado a BL y Contenedor. |

---

## 11. Mejoras que aporta

### Antes / después

| Proceso | Antes | Después |
|---|---|---|
| Cambio de ETD | Correo o edición directa | Solicitud con motivo, aprobación y verificación |
| Cambio de etapa | Se pedía por chat | Flujo aprobado con confirmación real de la fuente |
| BL / contenedor | Se transcribía dos veces | Se carga una vez, se sincroniza el ticket |
| Control de fechas | Excel manual | Reglas + exportación + resumen |
| Proyección de llegadas | Intuición | Etapa × semana, con tránsito por región |
| TLC | Seguimiento en la cabeza de una persona | Semáforo, CO y regla de 7 días |
| Factura vs PO | Revisión visual | Comparación automática con reporte |
| Autorizaciones | Confianza | Permisos en interfaz, lógica, API y base |
| Diagnóstico de errores | "No funcionó" | Log con petición y respuesta exactas |

### Capacidades que suelen sorprender en una demo

1. **El log de Raga.** Mostrar una llamada real con su cuerpo, su respuesta y su duración; y explicar que el token nunca estuvo en el navegador.
2. **La verificación de etapa.** La API puede decir "OK" y no mover nada; el sistema lo detecta releyendo.
3. **La reconstrucción de columnas de PDF.** El comparador entiende facturas distintas sin configurar cada una.
4. **La proyección por región.** Un puerto de embarque se traduce en días de tránsito y en una semana de llegada.
5. **La regla del CO.** No basta con tener el CO: tiene que llegar 7 días antes del arribo real.

---

## 12. Cómo medir el impacto

Para la feria conviene hablar de **líneas base a medir**, no de cifras inventadas. Propuesta de medición:

| Dimensión | Métrica | Cómo obtenerla |
|---|---|---|
| Velocidad | Días hábiles de documentación a liberación | KPI ya implementado |
| Calidad | Porcentaje de POs con documentación completa | KPI ya implementado |
| Cumplimiento | Porcentaje de cambios aprobados antes de escribir | Eventos por solicitud |
| Control | Solicitudes con más de 2 días pendientes | Recordatorios automáticos |
| Riesgo TLC | POs con CO fuera de la ventana de 7 días | Control TLC |
| Retrabajo | Diferencias factura/PO detectadas antes de facturar | Comparador |
| Confiabilidad | Porcentaje de escrituras verificadas en la fuente | Log de Raga |
| Adopción | Usuarios activos por módulo y por semana | Analítica de uso |

**Regla de oro para la feria:** si no lo mediste, dilo como objetivo, no como resultado.

---

## 13. El ecosistema: cómo se complementa con tus otros sistemas

> Esta sección está preparada para que la completes con tus sistemas reales. La estructura sirve aunque cambien los nombres.

### 13.1 El modelo de capas

Un ecosistema de soluciones no compite por la misma función. Se ordena por capas:

```
┌─────────────────────────────────────────────────────────┐
│  CAPA 4 · DECISIÓN                                      │
│  Analítica, proyección, escenarios, dirección            │
├─────────────────────────────────────────────────────────┤
│  CAPA 3 · GOBIERNO OPERATIVO   ← ESTE SISTEMA           │
│  Flujo, aprobaciones, control, trazabilidad              │
├─────────────────────────────────────────────────────────┤
│  CAPA 2 · EJECUCIÓN Y EVIDENCIA                         │
│  Documentos, captura, validación, archivo                │
├─────────────────────────────────────────────────────────┤
│  CAPA 1 · SISTEMAS DE REGISTRO                          │
│  ERP, Raga/Next, fuentes de verdad                       │
└─────────────────────────────────────────────────────────┘
```

**Este sistema ocupa la Capa 3.** No reemplaza a la Capa 1 (Raga sigue siendo dueño de la PO) y se alimenta de la Capa 2 (documentos y evidencia). Entrega a la Capa 4 los datos limpios y con contexto para decidir.

### 13.2 Mapa de tus soluciones

Completa la tabla. La columna "Punto de unión" es la que hace que el ecosistema se vea como sistema y no como lista de productos.

| Sistema | Qué problema resuelve | Capa | Punto de unión con este sistema | Estado |
|---|---|---|---|---|
| **[Sistema 1: nombre]** | [problema] | [1/2/3/4] | [Ej.: comparte el número de PO como llave] | [productivo/piloto] |
| **[Sistema 2: nombre]** | [problema] | [1/2/3/4] | [Ej.: entrega documentos que este sistema convierte en expediente] | [productivo/piloto] |
| **[Sistema 3: nombre]** | [problema] | [1/2/3/4] | [Ej.: consume los KPIs y la proyección] | [productivo/piloto] |
| **Gestión de Comercio Exterior** | Gobierna el cambio y la operación del embarque | 3 | Núcleo de unión: PO, documento, etapa, fecha | Productivo |

### 13.3 Las cuatro uniones que hay que explicar

No hace falta decir "están integrados". Hay que mostrar **por dónde** se unen:

1. **La PO como llave universal.** Todos los sistemas hablan del mismo número de orden. Ese identificador es el hilo que conecta captura, documentos, operación y analítica.
2. **El documento como evidencia.** Donde un sistema captura o valida un documento, este sistema lo convierte en parte del expediente y dispara el flujo (por ejemplo, Carga CAA → notificación por ruta → sincronización de etapa y ETD).
3. **El estado como lenguaje común.** Etapas del tablero, estados de solicitud y estados de sincronización permiten que cualquier sistema sepa en qué punto está el caso sin preguntar por chat.
4. **El dato limpio como salida.** Los KPIs, la proyección y el control de fechas ya están calculados; un sistema de analítica no tiene que reprocesar la operación.

### 13.4 Flujo de punta a punta (para dibujar en la feria)

```
[Captura / origen del dato]
        │  PO, proveedor, ruta
        ▼
[Documentos / evidencia] ──► Bandeja / Carga CAA
        │                         │
        │                         ▼
        │                  Expediente (ticket)
        │                         │
        │                         ▼
        │                  Kanban Dropship / ZF
        │                         │
        │        ┌────────────────┼─────────────────┐
        │        ▼                ▼                 ▼
        │   BL / Contenedor   Cambios de PO    Control TLC
        │        │                │                 │
        └────────┴────────────────┴─────────────────┘
                                 │
                                 ▼
                     [Analítica / Proyección / BI]
                                 │
                                 ▼
                        [Decisión y dirección]
```

### 13.5 Puntos de integración que ya existen

Estos son hechos, no promesas:

| Punto | Estado | Qué permite |
|---|---|---|
| API de Raga vía funciones de backend | Implementado | Leer y escribir PO con trazabilidad y token protegido. |
| Sincronización programada | Implementado | Completar BL, contenedor, etapa, ETD y fechas reales. |
| API para Power BI | Implementado | Consumir datos para analítica externa. |
| Reportes por correo | Implementado | Enviar el Control de Fechas a los responsables. |
| Exportación a Excel | Implementado | Comparador, control de fechas, BL y asignación. |
| Almacenamiento de archivos | Implementado | Documentos, facturas y evidencias. |

### 13.6 El mensaje de ecosistema para la feria

> "No construí una aplicación aislada. Construí la capa donde las soluciones se encuentran: donde el dato de una se convierte en evidencia para otra, donde un cambio se aprueba antes de ejecutarse y donde la dirección recibe una versión confiable de lo que pasó. Cada sistema resuelve una parte; juntos resuelven el ciclo completo."

---

## 14. Guion de presentación para la feria

### 14.1 Pitch de 30 segundos

> "En comercio exterior, el problema no es tener datos: es que cambian todo el tiempo y nadie sabe quién cambió qué. Este sistema convierte cada cambio en un flujo aprobado, sincroniza la operación con la fuente de verdad y deja evidencia de todo. No reemplaza el ERP: lo vuelve operable, controlable y medible."

### 14.2 Pitch de 2 minutos

> "Una PO de importación cambia decenas de veces: el ETD se mueve, la carga lista se adelanta, el incoterm se renegocia, el BL llega tarde. Cada cambio se maneja por correo, y al final nadie sabe qué versión es la buena.
>
> Este sistema pone orden en ese caos. Primero, un tablero visual donde cada expediente avanza por etapas con reglas claras. Segundo, un circuito de aprobación: nadie cambia una fecha crítica sin justificarlo y sin que alguien lo autorice. Tercero, una integración real con Raga: el sistema revalida antes de escribir, escribe campo por campo, verifica que el cambio se aplicó y registra la petición y la respuesta completas. Cuarto, control proactivo: fechas vencidas, documentos faltantes, CO del TLC que llega tarde, proyección de llegadas por semana.
>
> Y todo eso está conectado con el resto de mis soluciones: la PO es la llave, el documento es la evidencia, el estado es el lenguaje común y los indicadores son la salida para decidir."

### 14.3 Estructura sugerida de 10 minutos

| Minuto | Bloque | Qué mostrar | Mensaje |
|---|---|---|---|
| 0:00–0:45 | Gancho | Una PO con fechas contradictorias | "Esto pasa todos los días." |
| 0:45–1:45 | Problema | Los cinco dolores | "No es falta de datos, es falta de gobierno." |
| 1:45–3:00 | Mapa | El diagrama de módulos | "Un solo lugar para operar, aprobar y medir." |
| 3:00–5:00 | Demo 1: operación | Kanban → detalle → documentos | "El expediente deja de ser un correo." |
| 5:00–6:30 | Demo 2: gobierno | Solicitud ETD → aprobación → log | "Nada se cambia sin control ni evidencia." |
| 6:30–8:00 | Demo 3: inteligencia | Proyección, control de fechas, TLC | "El sistema avisa antes de que sea tarde." |
| 8:00–9:00 | Ecosistema | El diagrama de capas | "Cada solución resuelve una parte; juntas, el ciclo." |
| 9:00–10:00 | Cierre | Métricas y siguiente paso | "Esto ya opera; el siguiente paso es escalarlo." |

### 14.4 Recorrido de demo recomendado (7 clics)

1. **Dashboard** — foto general, sin explicar cada número.
2. **Kanban Dropship** — arrastrar una tarjeta y explicar la regla de avance.
3. **Detalle del expediente** — documentos, historial, BL.
4. **Solicitud de ETD** — crear una solicitud con motivo.
5. **Aprobaciones** — aprobar y mostrar el resultado.
6. **Log de Raga** — abrir una llamada y mostrar petición, respuesta y duración.
7. **Control de Fechas o TLC** — mostrar un hallazgo concreto y la exportación.

**Regla de demo:** nunca mostrar una pantalla vacía. Prepara datos reales o un conjunto de demo completo antes de la feria.

### 14.5 Mensajes clave (repetir tres veces)

1. **"Gobierna el cambio, no solo el dato."**
2. **"Verifica antes de decir que funcionó."**
3. **"Cada solución es una pieza; el ecosistema es el ciclo completo."**

### 14.6 Preguntas frecuentes y respuestas sugeridas

| Pregunta | Respuesta |
|---|---|
| ¿Reemplaza a Raga? | No. Raga es la fuente de verdad. Este sistema es la capa operativa que lo gobierna. |
| ¿Qué pasa si Raga falla? | La solicitud no se marca aprobada. Queda pendiente con el error documentado y se puede reintentar. |
| ¿Cómo evitan que dos personas aprueben lo mismo? | La actualización solo aplica si la solicitud sigue pendiente; si ya fue procesada, se rechaza la segunda. |
| ¿Cómo protegen el token de la API? | Vive en el backend. El navegador nunca lo ve. Cada llamada se registra con la credencial ocultas. |
| ¿Pueden verlo usuarios externos? | Sí, con el rol Cliente, acotado a BL y Contenedor. |
| ¿Cómo se conecta con mis otros sistemas? | Por la PO como llave, el documento como evidencia, el estado como lenguaje y los indicadores como salida. |
| ¿Cuánto tarda implementar un módulo nuevo? | Depende del contrato de la fuente; el patrón de solicitud, aprobación, escritura y auditoría ya está resuelto. |
| ¿Y si la API responde OK pero no cambia nada? | En etapa se relee la PO y se verifica. Si no cambió, no se da por aprobado. |

---

## 15. Prompts de imágenes por sección

> **Cómo usarlos:** cada prompt está en inglés porque los generadores visuales suelen responder mejor así. Mantén la misma paleta y el mismo tratamiento (3D isométrico editorial, luz suave de estudio, fondo limpio) para que todas las imágenes parezcan de la misma familia. Si tu generador acepta relación de aspecto, usa 16:9 para las de sección y 1:1 para las de módulo.

### 15.1 Imagen principal (hero de la presentación)

**Uso:** portada, pantalla de bienvenida, banner de la feria.
**Prompt:**
> A premium isometric 3D editorial illustration of a global trade control tower: a translucent dark navy platform holding miniature shipping containers, a cargo ship, a container crane and a small cargo plane, connected by glowing teal data lines to floating glass panels showing route maps and approval checkmarks. Deep navy and teal color palette with warm amber accent lights, soft cinematic studio lighting, subtle fog, clean minimal background, high detail, corporate technology aesthetic, shallow depth of field, 16:9 composition, no text, no logos.

### 15.2 El problema: la operación fragmentada

**Uso:** diapositiva del problema.
**Prompt:**
> An isometric 3D illustration of a fragmented logistics office: five floating islands of paperwork, spreadsheets, email envelopes, chat bubbles and shipping documents drifting apart in dark space, each with tangled red strings and disconnected arrows, a stressed tiny figure standing in the middle holding a purchase order. Muted navy background, desaturated colors with small red warning accents, soft studio lighting, clean minimal composition, editorial 3D style, 16:9, no text.

### 15.3 La solución: el centro de control

**Uso:** diapositiva de la solución.
**Prompt:**
> A clean isometric 3D illustration of a unified operations control center: a single glowing teal circular hub on a dark navy surface, with tidy modular panels arranged around it representing a kanban board, document folder, approval stamp, calendar and analytics chart, all connected by smooth organized lines. Calm and orderly mood, teal and navy palette with soft white highlights, subtle reflections, minimal background, high-end corporate 3D render, 16:9, no text.

### 15.4 Arquitectura funcional (mapa de módulos)

**Uso:** diapositiva del mapa del sistema.
**Prompt:**
> A precise isometric 3D diagram of a modular software platform: three stacked translucent layers labeled by icon only, the middle layer highlighted in glowing teal containing small floating modules for kanban board, document tray, approval checkmark, calendar and shield, with thin luminous connectors going up to an analytics layer and down to a database layer represented by a dark server block. Deep navy background, teal and soft cyan light, glassmorphism panels, elegant technical illustration, 16:9, no text.

### 15.5 Expedientes: el tablero kanban

**Uso:** sección Expedientes.
**Prompt:**
> An isometric 3D illustration of a floating kanban board made of frosted glass columns, each column holding a few clean cards with tiny icons, one card being lifted by a soft teal glow as it moves to the next column, a small calendar and document icon resting beside the board. Navy and teal palette, warm rim light, soft shadows, minimal studio background, corporate product visualization, 16:9, no text.

### 15.6 Orders: el circuito de aprobación

**Uso:** sección Orders / gobierno del cambio.
**Prompt:**
> An isometric 3D illustration of a secure approval pipeline: a document card entering a series of three floating glass gates, the first gate showing a magnifying glass, the second a green approval checkmark, the third a sealed lock, with a subtle audit trail of small glowing dots trailing behind the card. Deep navy background, teal and emerald accent lighting, precise and trustworthy mood, minimal composition, high detail, 16:9, no text.

### 15.7 Integración con Raga: el puente seguro

**Uso:** diapositiva de integración.
**Prompt:**
> An isometric 3D illustration of a secure data bridge between two dark platform islands, a glowing teal shielded conduit carrying small glowing data packets, a translucent shield icon hovering above the bridge, and a small audit log scroll floating beside it with tiny request and response symbols. Navy and teal palette, soft cyan glow, clean minimal background, technical editorial 3D render, 16:9, no text.

### 15.8 Sincronización y automatizaciones

**Uso:** diapositiva de automatización.
**Prompt:**
> An isometric 3D illustration of orbiting automation: a central dark navy database cube surrounded by three concentric glowing teal rings, with small icons of a clock, a document, a ship and a bell orbiting at different speeds, connected by thin light trails. Sense of continuous motion and reliability, soft studio lighting, minimal background, high-end 3D render, 16:9, no text.

### 15.9 Analítica, proyección y KPIs

**Uso:** sección de inteligencia operativa.
**Prompt:**
> An isometric 3D illustration of a floating analytics workspace: translucent glass panels showing abstract bar charts, a weekly heatmap grid and a rising line, small glowing pins connecting a world map to a calendar grid, all resting above a dark navy surface. Teal and emerald data highlights, soft amber accents, clean minimal studio background, crisp corporate 3D style, 16:9, no text.

### 15.10 Control TLC: el documento que llega a tiempo

**Uso:** diapositiva de Control TLC.
**Prompt:**
> A focused isometric 3D illustration of a certificate of origin document floating above a dark navy desk, surrounded by a glowing teal circular timeline with a green checkmark landing several days before a small ship arrival icon, a subtle shield with a leaf symbol nearby. Calm and precise mood, teal and warm gold accents, soft shadows, minimal background, editorial 3D render, 16:9, no text.

### 15.11 Comparador de documentos: factura contra PO

**Uso:** sección Herramientas.
**Prompt:**
> An isometric 3D illustration of two document sheets floating side by side, one an invoice and one a purchase order, with thin glowing teal lines matching rows between them and small red highlight marks on three mismatched values, a magnifying glass hovering above. Dark navy background, teal and subtle red accents, clean minimal composition, high detail corporate 3D render, 16:9, no text.

### 15.12 El ecosistema de soluciones (imagen de cierre)

**Uso:** diapositiva final del ecosistema.
**Prompt:**
> A wide isometric 3D illustration of a connected ecosystem: four glowing platform islands arranged in a gentle arc at different heights, each holding a distinct abstract module, all linked by luminous teal pathways converging into one central hub, with soft data streams flowing upward to a final analytics island. Deep navy and teal palette with warm amber highlights, cinematic soft lighting, subtle depth fog, premium technology keynote aesthetic, 16:9, no text, no logos.

### 15.13 Retrato / equipo (opcional)

**Uso:** cierre o sección "quién lo construyó".
**Prompt:**
> A warm editorial 3D illustration of a small product team of three abstract stylized figures standing on a dark navy platform, reviewing a floating translucent dashboard together, one pointing at a glowing teal chart, soft rim lighting, calm and collaborative mood, minimal background, premium corporate illustration style, 16:9, no text, no faces in detail.

### 15.14 Consejos de consistencia visual

- Usa **la misma paleta** en todas: navy profundo, teal, blanco suave y un acento ámbar.
- Evita texto dentro de las imágenes: el texto va en la diapositiva, no en la ilustración.
- Mantén el mismo ángulo isométrico y el mismo tipo de luz.
- Si una imagen sale con demasiados elementos, agrega al prompt: `minimal composition, generous negative space`.

---

## 16. Checklist de la feria

### Antes
- [ ] Datos de demo cargados: al menos 20 expedientes, 8 solicitudes, 3 POs con TLC, 1 factura y 1 PO para el comparador.
- [ ] Usuario administrador y usuario cliente disponibles para mostrar permisos.
- [ ] Log de Raga con llamadas reales de la demo (no vacío).
- [ ] Una solicitud pendiente creada para aprobarla en vivo.
- [ ] Capturas de respaldo por si falla el internet.
- [ ] Cronómetro probado: 10 minutos reales.

### Durante
- [ ] Empezar por el problema, no por la pantalla.
- [ ] Una idea por diapositiva.
- [ ] En la demo, narrar el "por qué", no el "clic".
- [ ] Mostrar el log de Raga: es el diferenciador más difícil de copiar.
- [ ] Cerrar con el mapa del ecosistema, no con una lista de funciones.

### Después
- [ ] Dejar el documento de una página con el pitch y el contacto.
- [ ] Registrar los tres intereses más repetidos.
- [ ] Agendar seguimiento con quien preguntó por integración.

---

## 17. Glosario operativo

| Término | Significado |
|---|---|
| **PO** | Purchase Order / orden de compra. Es la llave de todo el sistema. |
| **ETD** | Estimated Time of Departure (salida estimada). |
| **ATD** | Actual Time of Departure (salida real). |
| **ETA** | Estimated Time of Arrival (llegada estimada). |
| **ATA** | Actual Time of Arrival (llegada real). |
| **BL** | Bill of Lading, documento de transporte marítimo. |
| **CO** | Certificate of Origin, certificado de origen (clave para TLC). |
| **TLC** | Tratado de Libre Comercio; aquí, el control del CO y sus plazos. |
| **Incoterm** | Condición de compraventa que define quién paga flete, seguro, etc. |
| **Dropship** | Modalidad de envío directo del proveedor al destino. |
| **ZF** | Zona Franca. |
| **Bandeja** | Documentos recibidos que aún no se convierten en expediente. |
| **Carga CAA** | Carga masiva de documentos asociados a POs. |
| **Kanban** | Tablero visual por etapas. |
| **Raga / Next** | Sistema de registro que guarda la PO y sus datos. |
| **RLS** | Row Level Security: control de acceso a nivel de fila en la base. |

---

## 18. Anexo: inventario técnico

### 18.1 Módulos y responsabilidades

| Módulo | Responsabilidad principal |
|---|---|
| Expedientes | Operación diaria, documentos, etapas y tiempos. |
| Orders · Cambios | Gobierno del cambio con aprobación y verificación. |
| Orders · BL y Contenedor | Portal acotado para agentes de carga. |
| Orders · Análisis de Carga | Asignación, proyección y control de fechas. |
| Orders · Control TLC | Seguimiento de CO y documentación. |
| Herramientas | Comparador factura vs PO. |
| Configuración | Usuarios, rutas, notificaciones y permisos. |

### 18.2 Funciones de backend

| Función | Rol |
|---|---|
| `raga-olo` | Puente con la API de Raga: consulta, actualización de ETD, etapa y campos. Devuelve traza. |
| `sincronizar-raga-dropship` | Barrido por lotes de tickets activos. |
| `sincronizar-raga-bandeja` | Etapa y ETD de la bandeja. |
| `actualizar-bl-contenedor-raga` | Actualiza BL y contenedor y sincroniza el ticket. |
| `control-tlc` | Arma el listado del Control TLC. |
| `ocr-factura` | Lectura de facturas con IA. |
| `enviar-reporte-control-fechas` | Envío del reporte por correo. |
| `cola-reporte-control-fechas` | Cola de envíos. |
| `powerbi-api` | Salida de datos para analítica externa. |

### 18.3 Tablas principales

- **Operación:** `expedientes`, `documentos_caa`, `expedientes_historial`, `expedientes_tiempos_estados`.
- **Cambios:** `etd_initial_change_requests/events`, `order_field_change_requests/events`, `po_etapa_change_requests/events`, `po_date_change_requests/events`.
- **Control:** `control_tlc_co`, `control_fechas_*`.
- **Carga:** `agente_carga_pos/cargas/comparativo`, `proyeccion_carga_pos/cargas`.
- **Integración:** `raga_api_logs`, `raga_sync_dropship`, `raga_sync_corridas`, `carga_bl_change_events`.
- **Sistema:** `usuarios`, `roles`, `usuario_roles`, `notificaciones`, `configuracion_sistema`.

### 18.4 Principios de diseño que conviene mencionar

1. **La fuente manda.** Se lee antes de escribir y se verifica después.
2. **Un cambio, un registro.** Cada solicitud genera eventos y cada llamada deja traza.
3. **Campo por campo.** Un dato inválido no arrastra al resto.
4. **Permisos en cuatro capas.** Interfaz, lógica, API y base.
5. **Todo lo automático es reanudable.** Lotes, pausas y avance guardado.
6. **Nada se borra sin dejar rastro.** Historial, bitácoras y eventos.

---

### Nota final

Este documento describe **lo que el sistema hace hoy**. Para la feria, la parte más valiosa no es la lista de módulos: es la idea de que la operación puede ser gobernada, verificada y medida sin reemplazar los sistemas que la empresa ya usa. Esa es la historia que conviene contar.