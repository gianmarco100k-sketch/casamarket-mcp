import os
import sys
import json
import datetime
import asyncio
import re
import shutil
import zipfile
import tempfile
import aiohttp
import pandas as pd
import streamlit as st
from bs4 import BeautifulSoup
from playwright.async_api import async_playwright
from openpyxl import load_workbook
from openpyxl.styles import Alignment

# Copiar video de fondo a la carpeta estática de Streamlit para poder servirlo
def setup_static_video():
    try:
        streamlit_static_path = os.path.join(os.path.dirname(st.__file__), "static")
        if os.path.exists(streamlit_static_path):
            src_video = "try2.mov"
            if os.path.exists(src_video):
                dest_video = os.path.join(streamlit_static_path, "try2.mov")
                if not os.path.exists(dest_video) or os.path.getsize(src_video) != os.path.getsize(dest_video):
                    shutil.copy(src_video, dest_video)
    except Exception:
        pass

setup_static_video()

# ---------------------------------------------------------------------------
# CONFIGURACIÓN
# ---------------------------------------------------------------------------
st.set_page_config(page_title="ALIBADATA - Extractor Masivo", layout="wide")

# Estilos CSS personalizados para estética premium futurista, neón y glassmorphism
st.markdown("""
<style>
    /* Forzar fondo oscuro en html y body para evitar filtraciones blancas */
    html, body {
        background-color: #09070f !important;
        background: radial-gradient(circle at 50% 50%, #17112d 0%, #09070f 100%) !important;
    }
    
    /* Hacer transparente Streamlit para ver el fondo y el video */
    .stApp, 
    [data-testid="stAppViewContainer"], 
    [data-testid="stMainBlockContainer"],
    .main,
    .main .block-container,
    [data-testid="stHeader"],
    footer,
    header {
        background-color: transparent !important;
        background: transparent !important;
        color: #e2e8f0 !important;
        font-family: 'Outfit', 'Inter', -apple-system, sans-serif;
    }
    
    /* Barra lateral translúcida estilo glassmorphism */
    [data-testid="stSidebar"] {
        background-color: rgba(13, 10, 24, 0.75) !important;
        backdrop-filter: blur(20px) !important;
        border-right: 1px solid rgba(0, 242, 254, 0.1) !important;
    }
    
    /* Título SaaS Minimalista Premium (Estilo Vercel, Supabase, Cursor) */
    .neon-title {
        font-size: clamp(1.8rem, 4vw, 2.5rem) !important;
        font-weight: 800;
        color: #ffffff !important;
        letter-spacing: -0.02em !important;
        line-height: 1.05 !important;
        margin-bottom: 6px;
        text-shadow: none !important;
        font-family: 'Outfit', 'Inter', -apple-system, sans-serif;
    }
    .neon-title span {
        font-size: clamp(2.3rem, 5.5vw, 3.8rem) !important;
        font-weight: 900 !important;
        background: linear-gradient(90deg, #22D3EE 0%, #A855F7 100%) !important;
        background-size: 200% auto !important;
        -webkit-background-clip: text !important;
        -webkit-text-fill-color: transparent !important;
        letter-spacing: -0.04em !important;
        text-shadow: 0 0 12px rgba(59, 130, 246, 0.15) !important;
        filter: none !important;
        display: inline-block;
        animation: shine 8s linear infinite !important;
    }
    @keyframes shine {
        0% { background-position: 0% 50%; }
        50% { background-position: 100% 50%; }
        100% { background-position: 0% 50%; }
    }
    
    /* Subtítulo decorado con alto contraste */
    .subtitle {
        color: #ffffff !important;
        font-weight: 600 !important;
        font-size: 1.15rem;
        margin-bottom: 30px;
        border-left: 3px solid #ff4e00;
        padding-left: 10px;
        text-shadow: 0px 1px 3px rgba(0, 0, 0, 0.7);
    }
    
    /* Pestañas (Tabs) estilizadas */
    .stTabs [data-baseweb="tab-list"] {
        gap: 12px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.05);
        padding-bottom: 8px;
    }
    .stTabs [data-baseweb="tab"] {
        background-color: rgba(255, 255, 255, 0.02) !important;
        border: 1px solid rgba(255, 255, 255, 0.05) !important;
        border-radius: 8px !important;
        padding: 10px 20px !important;
        color: #ffffff !important;
        font-weight: 600 !important;
        transition: all 0.3s ease;
    }
    .stTabs [aria-selected="true"] {
        background-color: rgba(0, 242, 254, 0.12) !important;
        border-color: rgba(0, 242, 254, 0.4) !important;
        color: #00f2fe !important;
        box-shadow: 0 0 15px rgba(0, 242, 254, 0.25) !important;
    }

    /* Caja de carga de archivos (Drag & Drop) GIGANTE y con borde neón interactivo */
    [data-testid="stFileUploaderDropzone"] {
        min-height: 220px !important;
        background: rgba(13, 10, 24, 0.5) !important;
        border: 2px dashed rgba(0, 242, 254, 0.35) !important;
        border-radius: 16px !important;
        padding: 40px !important;
        display: flex !important;
        flex-direction: column !important;
        align-items: center !important;
        justify-content: center !important;
        transition: all 0.3s ease-in-out !important;
        width: 100% !important;
        box-shadow: inset 0 0 15px rgba(0, 0, 0, 0.2) !important;
    }
    [data-testid="stFileUploaderDropzone"]:hover {
        border-color: rgba(0, 242, 254, 0.8) !important;
        box-shadow: 0 0 30px rgba(0, 242, 254, 0.3), inset 0 0 20px rgba(0, 242, 254, 0.05) !important;
        background: rgba(0, 242, 254, 0.04) !important;
    }
    
    /* Quitar estilos por defecto del contenedor padre */
    [data-testid="stFileUploader"] {
        border: none !important;
        background: transparent !important;
        padding: 0 !important;
    }
    
    /* Alinear contenido interno del uploader de forma perfectamente simétrica */
    [data-testid="stFileUploaderDropzone"] section {
        display: flex !important;
        flex-direction: column !important;
        align-items: center !important;
        justify-content: center !important;
        text-align: center !important;
        width: 100% !important;
    }

    [data-testid="stFileUploaderDropzone"] section > input + div {
        display: flex !important;
        flex-direction: column !important;
        align-items: center !important;
        justify-content: center !important;
    }

    [data-testid="stFileUploaderDropzone"] button {
        background: linear-gradient(135deg, rgba(0, 242, 254, 0.1) 0%, rgba(79, 172, 254, 0.1) 100%) !important;
        border: 1px solid rgba(0, 242, 254, 0.4) !important;
        color: #00f2fe !important;
        border-radius: 8px !important;
        padding: 8px 20px !important;
        font-size: 0.95rem !important;
        margin-top: 15px !important;
        box-shadow: 0 0 10px rgba(0, 242, 254, 0.1) !important;
        transition: all 0.2s ease !important;
    }
    [data-testid="stFileUploaderDropzone"] button:hover {
        background: rgba(0, 242, 254, 0.25) !important;
        border-color: #00f2fe !important;
        box-shadow: 0 0 20px rgba(0, 242, 254, 0.4) !important;
        color: #ffffff !important;
    }
    
    /* Botones de acción con gradiente neón púrpura a cian y sombras dinámicas */
    .stButton>button {
        background: linear-gradient(135deg, #7b2cbf 0%, #3a0ca3 100%) !important;
        border: 1px solid rgba(0, 242, 254, 0.3) !important;
        color: #00f2fe !important;
        border-radius: 10px !important;
        padding: 12px 35px !important;
        font-weight: 700 !important;
        font-size: 1.05rem !important;
        box-shadow: 0 0 15px rgba(123, 44, 191, 0.3) !important;
        transition: all 0.25s ease-in-out;
        margin-top: 15px;
    }
    .stButton>button:hover {
        transform: translateY(-2px);
        box-shadow: 0 0 25px rgba(0, 242, 254, 0.55) !important;
        border-color: #00f2fe !important;
        color: #ffffff !important;
    }
    
    /* Responsive alignment para el botón de Iniciar Procesamiento */
    @media (max-width: 767px) {
        .stButton {
            display: flex !important;
            justify-content: center !important;
            width: 100% !important;
        }
        .stButton>button {
            width: 100% !important;
            max-width: 320px !important;
        }
    }
    @media (min-width: 768px) {
        .stButton {
            display: flex !important;
            justify-content: flex-start !important;
            width: 100% !important;
        }
        .stButton>button {
            width: auto !important;
            min-width: 240px !important;
        }
    }
    
    /* Contenedores translúcidos (Glassmorphism) */
    .css-1r6g72h, [data-testid="stForm"], [data-testid="stDataFrameView"] {
        background: rgba(18, 15, 30, 0.65) !important;
        backdrop-filter: blur(15px) !important;
        border: 1px solid rgba(255, 255, 255, 0.08) !important;
        border-radius: 16px !important;
        padding: 25px !important;
        box-shadow: 0 10px 40px 0 rgba(0, 0, 0, 0.45) !important;
    }
    
    /* Input box */
    .stTextInput input {
        background-color: rgba(255, 255, 255, 0.03) !important;
        border: 1px solid rgba(255, 255, 255, 0.1) !important;
        border-radius: 8px !important;
        color: #ffffff !important;
        transition: all 0.3s ease;
    }
    .stTextInput input:focus {
        border-color: #00f2fe !important;
        box-shadow: 0 0 12px rgba(0, 242, 254, 0.25) !important;
    }
    /* Video de fondo a pantalla completa con desenfoque glassmorphic */
    #bg-video {
        position: fixed;
        right: 0;
        bottom: 0;
        min-width: 100%;
        min-height: 100%;
        width: auto;
        height: auto;
        z-index: -100;
        background-size: cover;
        opacity: 0.85;
        filter: brightness(0.38) contrast(1.1) blur(4px);
    }
    
    /* Forzar textos a blanco de alto contraste */
    p, span, label, [data-testid="stMarkdownContainer"] p, [data-testid="stMarkdownContainer"] span {
        color: #ffffff !important;
        font-weight: 600 !important;
        text-shadow: 0px 1px 2px rgba(0, 0, 0, 0.8);
    }
    
    /* Footer no sticky en el fondo del documento flow */
    .footer-container {
        margin-top: 60px !important;
        margin-bottom: 20px !important;
        width: 100%;
        color: rgba(255, 255, 255, 0.45) !important;
        text-align: center;
        font-size: 0.88rem;
        padding-top: 15px;
        border-top: 1px solid rgba(255, 255, 255, 0.05);
        font-family: 'Outfit', sans-serif;
    }
    
    .footer-container span {
        color: #ffffff !important;
        font-weight: 800 !important;
    }
    
    /* Estilo personalizado para cajas de alerta / notificaciones (Alerts/Warnings) */
    [data-testid="stAlert"] {
        background: rgba(18, 15, 30, 0.75) !important;
        backdrop-filter: blur(12px) !important;
        border: 1px solid rgba(0, 242, 254, 0.3) !important;
        border-radius: 12px !important;
        box-shadow: 0 0 15px rgba(0, 242, 254, 0.15) !important;
        color: #ffffff !important;
    }
    
    [data-testid="stAlert"] p, [data-testid="stAlert"] span, [data-testid="stAlert"] li {
        color: #ffffff !important;
        font-weight: 600 !important;
        text-shadow: none !important;
    }
    
    [data-testid="stAlert"] svg {
        fill: #00f2fe !important;
        color: #00f2fe !important;
    }
</style>
""", unsafe_allow_html=True)

# Cargar .env manualmente si existe
if os.path.exists(".env"):
    with open(".env", "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, val = line.split("=", 1)
                os.environ[key.strip()] = val.strip().strip('"').strip("'")

# ---------------------------------------------------------------------------
# AUXILIARES DE NAVEGACIÓN Y EXTRACCIÓN
# ---------------------------------------------------------------------------
def clean_alibaba_image_url(url: str) -> str:
    if not url or not isinstance(url, str):
        return None
    url = url.strip()
    if url.startswith("//"):
        url = "https:" + url
    if not url.startswith("http"):
        return None
    url_lower = url.lower()
    if not ("alicdn.com" in url_lower or "alibaba.com" in url_lower or "aliexpress.com" in url_lower):
        return None
    blocklist = ["icon", "arrow", "play", "logo", "loading", "shield", "check", "flag", "supplier", "avatar", "profile"]
    if any(x in url_lower for x in blocklist):
        return None
    cleaned = re.sub(r'(\.(?:jpg|jpeg|png|webp|gif))_.*$', r'\1', url, flags=re.IGNORECASE)
    cleaned = cleaned.split('?')[0]
    return cleaned

async def download_media_bytes(session: aiohttp.ClientSession, url: str, is_video: bool = False) -> tuple:
    try:
        async with session.get(url, timeout=aiohttp.ClientTimeout(total=20)) as resp:
            if resp.status == 200:
                content = await resp.read()
                if is_video and len(content) > 50000:
                    return content, ".mp4"
                elif not is_video and len(content) > 1000:
                    return content, ".jpg"
    except Exception:
        pass
    return None, None

async def wait_for_product_load(page, timeout_sec=25) -> bool:
    start_time = asyncio.get_event_loop().time()
    while asyncio.get_event_loop().time() - start_time < timeout_sec:
        main_el = await page.query_selector('[data-module="MainImage"]')
        if not main_el:
            main_el = await page.query_selector('.main-image')
        if not main_el:
            main_el = await page.query_selector('video')
        if not main_el:
            main_el = await page.query_selector('.gallery-info')
            
        if main_el:
            return True
            
        title = (await page.title()).lower()
        content = await page.content()
        url = page.url.lower()
        
        if "404" in title or "error" in title or "not found" in title or "no longer available" in content.lower():
            return False
            
        is_blocked = (
            "captcha" in title or
            "interception" in title or
            "verification" in title or
            "security check" in title or
            "baxia-dialog" in content or
            "slide to verify" in content.lower() or
            "punish" in url
        )
        
        if is_blocked:
            await asyncio.sleep(2)
        else:
            await asyncio.sleep(1)
            
    return False

# ---------------------------------------------------------------------------
# EXTRACTORES HTML
# ---------------------------------------------------------------------------
def parse_html_content(html: str) -> dict:
    soup = BeautifulSoup(html, "html.parser")
    title = soup.title.string.strip() if soup.title else ""
    
    # Extraer especificaciones técnicas de la tabla
    attributes = {}
    for item in soup.select('.attribute-item, .do-entry-item, .attr-item, .product-attribute-item, .specification-item'):
        key_el = item.select_one('.attribute-name, .attr-name, .label, .do-entry-item-key, .name, dt')
        val_el = item.select_one('.attribute-value, .attr-value, .value, .do-entry-item-val, .val, dd')
        if key_el and val_el:
            k = re.sub(r':$', '', key_el.get_text().strip())
            v = val_el.get_text().strip()
            if k and v:
                attributes[k] = v
                
    # Extraer descripción original
    description = ""
    desc_el = soup.select_one(".product-description, .product-detail, .description-content, #product-description")
    if desc_el:
        description = desc_el.get_text().strip()
    else:
        description = " ".join([p.get_text().strip() for p in soup.select("p")[:5]])

    # Extraer imágenes de la galería
    images = set()
    for img in soup.select(".detail-gallery img, .main-image img, .gallery-info img, img"):
        src = img.get('src') or img.get('data-src') or img.get('data-lazy-src')
        cleaned = clean_alibaba_image_url(src)
        if cleaned:
            images.add(cleaned)
            
    # Extraer videos
    videos = set()
    for video in soup.select("video, source"):
        src = video.get('src')
        if src and ".mp4" in src.lower():
            if src.startswith("//"):
                src = "https:" + src
            videos.add(src)

    return {
        "title_original": title,
        "description_original": description,
        "attributes_original": attributes,
        "images": list(images)[:10],
        "videos": list(videos)
    }

# ---------------------------------------------------------------------------
# API DE ANTHROPIC (CLAUDE HAIKU 4.5)
# ---------------------------------------------------------------------------
async def query_anthropic_api(session: aiohttp.ClientSession, api_key: str, code: str, title_org: str, desc_org: str, attrs_org: dict) -> dict:
    url = "https://api.anthropic.com/v1/messages"
    headers = {
        "x-api-key": api_key,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json"
    }
    
    system_prompt = "Eres un experto redactor de comercio electrónico para una juguetería peruana. Tu tono debe ser cercano y persuasivo, en español, optimizado para Shopify."
    
    prompt = f"""
    A partir de la siguiente información técnica y descripción original de un producto importado en Alibaba, genera contenido optimizado para Shopify.
    
    INFORMACIÓN DEL PRODUCTO:
    - Código/SKU: {code}
    - Título Original: {title_org}
    - Descripción Original: {desc_org}
    - Tabla Técnica Original (Atributos): {json.dumps(attrs_org, ensure_ascii=False)}
    
    REGLAS ESTRICTAS DE GENERACIÓN:
    1. Utiliza EXCLUSIVAMENTE la información confirmada del producto. No inventes características, funciones, accesorios, beneficios, materiales, edades recomendadas ni medidas. Si un campo no está especificado en la tabla o descripción, no lo asumas.
    2. Genera los siguientes campos en español con un tono cercano y persuasivo:
       - "titulo_shopify": Título claro, comercial y natural. Máximo 70 caracteres. No incliquas cantidades mayoristas ni el nombre del proveedor. No uses afirmaciones exageradas no comprobadas como "100% original" o "el mejor".
       - "descripcion_corta": Un solo párrafo, entre 60 y 100 palabras. Redacción comercial y natural que explica qué es el producto y sus funciones principales. Lista para copiar y pegar en Shopify. No menciones Alibaba, China, proveedor, MOQ ni precios mayoristas.
       - "descripcion_completa": Entre 100 y 180 palabras. Español natural y fácil de entender, orientado a una tienda peruana de juguetes y productos importados. Corrige las traducciones automáticas extrañas de Alibaba.
       - "caracteristicas_en_parrafo": Convierte la tabla técnica en un solo párrafo ordenado y legible de unas 40-70 palabras. Parafrasea y mejora la redacción sin alterar los datos. (Ejemplo: 'Este producto está fabricado en plástico y cuenta con funciones de luz y sonido. Corresponde a la categoría de juguetes electrónicos y se presenta en caja con ventana.')
       - "ficha_tecnica": Una ficha técnica estructurada en formato texto, manteniendo exactamente estos campos por separado si están disponibles (omite los que no se encuentren en la página):
         - Material:
         - Funciones:
         - Tipo:
         - Modelo:
         - Presentación:
         - Medidas:
         - Unidades por caja:
         - Peso:
         - Origen:
         - Otros datos:
         No uses texto como "no disponible" o "N/A" para campos vacíos; simplemente omítelos.
    
    RETORNA EL RESULTADO EXCLUSIVAMENTE EN UN OBJETO JSON CON LAS CLAVES EXACTAS INDICADAS. NO INCLUYAS NINGUNA INTRODUCCIÓN NI EXPLICACIÓN, SOLO EL OBJETO JSON LIMPIO.
    """
    
    payload = {
        "model": "claude-haiku-4-5-20251001",
        "max_tokens": 2048,
        "system": system_prompt,
        "messages": [{"role": "user", "content": prompt}]
    }
    
    try:
        async with session.post(url, json=payload, headers=headers, timeout=aiohttp.ClientTimeout(total=45)) as resp:
            if resp.status == 200:
                resp_json = await resp.json()
                text = resp_json['content'][0]['text']
                text_clean = text.strip()
                if text_clean.startswith("```json"):
                    text_clean = text_clean[7:]
                if text_clean.endswith("```"):
                    text_clean = text_clean[:-3]
                text_clean = text_clean.strip()
                return json.loads(text_clean)
    except Exception:
        pass
    return None

# ---------------------------------------------------------------------------
# INTERFAZ GRÁFICA DE STREAMLIT
# ---------------------------------------------------------------------------
def main():
    # Inyectar video de fondo HTML
    st.markdown("""
    <video autoplay loop muted playsinline id="bg-video">
      <source src="/try2.mov" type="video/mp4">
    </video>
    """, unsafe_allow_html=True)

    # Título Neón y Subtítulo
    st.markdown('<div class="neon-title">ALIBADATA —<br><span>Extractor Masivo</span></div>', unsafe_allow_html=True)
    st.markdown('<div class="subtitle">Herramienta de extracción y traducción inteligente para e-commerce.</div>', unsafe_allow_html=True)
    
    # Cargar API Keys internamente desde el entorno (.env) de forma segura
    anthropic_key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    scraper_api_key = os.environ.get("SCRAPER_API_KEY", os.environ.get("SCRAPPER_API_KEY", "")).strip()

    # Opciones de procesamiento en el Sidebar (Glassmorphic)
    st.sidebar.header("⚙️ Opciones de Descarga")
    run_description = st.sidebar.checkbox("Reformular descripción (Shopify Copy)", value=True)
    run_images = st.sidebar.checkbox("Descargar imágenes principales", value=False)
    run_videos = st.sidebar.checkbox("Descargar video de producto", value=False)

    # Advertencia de Entorno Cloud sin Proxy
    is_on_cloud = bool(os.environ.get("PORT"))
    if is_on_cloud and not scraper_api_key:
        st.warning(
            "⚠️ **Aviso de Entorno Cloud (Railway):** Estás ejecutando en la nube sin una clave `SCRAPER_API_KEY`. "
            "Alibaba detecta y bloquea de inmediato las IPs de servidores en la nube con captchas. "
            "Para un funcionamiento autónomo en internet, agrega la variable `SCRAPER_API_KEY` en Railway. "
            "De lo contrario, ejecuta la aplicación de forma local en tu computadora, donde se abrirá el navegador Chromium visible "
            "para que puedas resolver los captchas manualmente."
        )

    # Entradas de Datos
    tab1, tab2 = st.tabs(["📊 Procesar Excel", "🔗 Procesar Enlace Único"])
    
    uploaded_file = None
    single_url = ""
    single_code = ""

    with tab1:
        st.markdown("<p style='color:#a0aec0; font-size:0.95rem; margin-bottom: 10px;'>Sube tu plantilla Excel para iniciar la extracción masiva de productos:</p>", unsafe_allow_html=True)
        uploaded_file = st.file_uploader("Arrastra tu Excel", type=["xlsx", "xls", "csv"], label_visibility="collapsed")
        
    with tab2:
        st.markdown("<p style='color:#a0aec0; font-size:0.95rem; margin-bottom: 10px;'>Pega la URL de Alibaba de un solo producto para procesar de forma individual:</p>", unsafe_allow_html=True)
        col1, col2 = st.columns([3, 1])
        with col1:
            single_url = st.text_input("Enlace de Alibaba o AliExpress:")
        with col2:
            single_code = st.text_input("Código de Producto (SKU):", placeholder="Ej: PM-100")

    # Iniciar Procesamiento
    if st.button("🚀 Iniciar Procesamiento"):
        if run_description and not anthropic_key:
            st.error("❌ Error: No se ha configurado la clave ANTHROPIC_API_KEY en el servidor.")
            return

        products_to_process = []
        
        if uploaded_file is not None:
            try:
                # Cargar Excel sin asumir fila de cabecera fija o columna fija
                df = pd.read_excel(uploaded_file, header=None)
                
                # 1. Buscar dinámicamente qué columna contiene URLs de Alibaba/AliExpress
                url_col_idx = None
                for col_idx in range(df.shape[1]):
                    col_values = df.iloc[:, col_idx].dropna().astype(str)
                    if col_values.str.contains("alibaba.com|aliexpress.com", case=False).any():
                        url_col_idx = col_idx
                        break
                
                if url_col_idx is None:
                    st.error("❌ No se encontró ninguna columna con enlaces válidos de Alibaba o AliExpress en este archivo Excel.")
                    return
                
                # 2. Buscar columnas de código (pueden ser una o dos columnas)
                # Buscaremos cabeceras en las primeras 6 filas que contengan "cod", "sku", "item", "model"
                code_cols = []
                for r_idx in range(min(6, len(df))):
                    row_vals = df.iloc[r_idx].fillna("").astype(str)
                    for col_idx, val in enumerate(row_vals):
                        val_lower = val.lower()
                        if col_idx != url_col_idx and any(x in val_lower for x in ["cod", "sku", "item", "model", "art"]):
                            if col_idx not in code_cols:
                                code_cols.append(col_idx)
                
                # Si no se encuentran cabeceras de código, asumir columnas B y C (1 y 2) como default
                if not code_cols:
                    if df.shape[1] > 2:
                        code_cols = [1, 2]
                    elif df.shape[1] > 1:
                        code_cols = [1]
                    else:
                        code_cols = [0]
                
                # 3. Buscar la fila donde empiezan los datos reales
                start_row_idx = 0
                for idx, row in df.iterrows():
                    link = str(row[url_col_idx]).strip() if pd.notna(row[url_col_idx]) else ""
                    if link and ("alibaba.com" in link.lower() or "aliexpress.com" in link.lower()):
                        start_row_idx = idx
                        break
                
                # 4. Extraer productos recorriendo las filas desde la fila de inicio
                for idx in range(start_row_idx, len(df)):
                    row = df.iloc[idx]
                    link = str(row[url_col_idx]).strip() if pd.notna(row[url_col_idx]) else ""
                    if link and ("alibaba.com" in link.lower() or "aliexpress.com" in link.lower()):
                        # Unir los valores de las columnas de código con guión
                        code_parts = []
                        for c_col in code_cols:
                            val = str(row[c_col]).strip() if pd.notna(row[c_col]) else ""
                            if val and "http" not in val.lower() and len(val) < 25:
                                val_clean = re.sub(r'[\\/*?:"<>|]', '', val)
                                code_parts.append(val_clean)
                        
                        code = "-".join(code_parts).strip()
                        if not code:
                            code = f"PROD_{idx+1}"
                        products_to_process.append({"code": code, "url": link, "row": idx+1})
            except Exception as e:
                st.error(f"Error al abrir el Excel: {e}")
                return
        elif single_url.strip():
            code = single_code.strip() if single_code.strip() else "PRODUCTO_INDIVIDUAL"
            products_to_process.append({"code": code, "url": single_url.strip(), "row": 1})
        else:
            st.error("Por favor, sube un archivo Excel o pega un enlace de Alibaba.")
            return

        if not products_to_process:
            st.warning("No se encontraron enlaces de Alibaba válidos para procesar.")
            return

        st.info(f"Procesando {len(products_to_process)} productos...")
        
        # Crear directorios temporales de descarga
        temp_dir = tempfile.mkdtemp()
        images_zip_dir = os.path.join(temp_dir, "descargas_media")
        os.makedirs(images_zip_dir, exist_ok=True)
        
        progress_bar = st.progress(0.0)
        log_area = st.empty()
        
        results = []
        
        async def process_all():
            async with aiohttp.ClientSession() as session:
                browser = None
                playwright_obj = None
                page = None
                intercepted_videos = set()
                
                # Definir callback para capturar videos por red
                def handle_response(response):
                    if ".mp4" in response.url.lower():
                        intercepted_videos.add(response.url)
                        
                def create_empty_result(code: str, url: str, estado: str, error_msg: str) -> dict:
                    return {
                        "CODIGO": code,
                        "URL_ALIBABA": url,
                        "TITULO_ORIGINAL": "",
                        "DESCRIPCION_ORIGINAL": "",
                        "CARACTERISTICAS_ORIGINALES": "{}",
                        "TITULO_SHOPIFY": "",
                        "DESCRIPCION_CORTA": "",
                        "DESCRIPCION_COMPLETA": "",
                        "CARACTERISTICAS_EN_PARRAFO": "",
                        "FICHA_TECNICA": "",
                        "ESTADO": estado,
                        "ERROR": error_msg,
                        "IMAGENES_DESCARGADAS": 0,
                        "VIDEOS_DESCARGADOS": 0,
                        "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    }
                        
                for idx, prod in enumerate(products_to_process):
                    code = prod["code"]
                    url = prod["url"]
                    
                    log_area.text(f"🔄 [{idx+1}/{len(products_to_process)}] Procesando {code}...")
                    
                    html_content = ""
                    raw_parsed = None
                    
                    # 1. Extracción (vía ScraperAPI o Playwright Local)
                    if scraper_api_key:
                        max_scraper_retries = 3
                        for attempt in range(1, max_scraper_retries + 1):
                            proxy_url = f"http://api.scraperapi.com?api_key={scraper_api_key}&url={url}&render=true"
                            try:
                                log_area.text(f"🔄 [{idx+1}/{len(products_to_process)}] Consultando ScraperAPI (Intento {attempt}/{max_scraper_retries}) para {code}...")
                                async with session.get(proxy_url, timeout=60) as resp:
                                    if resp.status == 200:
                                        html_content = await resp.text()
                                        raw_parsed = parse_html_content(html_content)
                                        if raw_parsed:
                                            break
                                    else:
                                        log_area.text(f"⚠️ Intento {attempt} falló con estado HTTP {resp.status} para {code}")
                            except Exception as e:
                                log_area.text(f"❌ Error en intento {attempt} de ScraperAPI para {code}: {e}")
                            
                            if attempt < max_scraper_retries:
                                await asyncio.sleep(2 * attempt)
                    
                    if not raw_parsed:
                        # Fallback a Playwright robusto (Soporta lazy loading e interceptación de videos)
                        try:
                            if not browser:
                                playwright_obj = await async_playwright().start()
                                # Si corre localmente en tu Mac, abrir el navegador visible (headless=False) para resolver captchas
                                is_headless = True if os.environ.get("PORT") else False
                                browser = await playwright_obj.chromium.launch(
                                    headless=is_headless,
                                    args=["--disable-blink-features=AutomationControlled"]
                                )
                                page = await browser.new_page()
                                
                                # Si no se requiere descargar archivos pesados, bloquearlos para mayor velocidad
                                if not run_images and not run_videos:
                                    async def block_assets(route):
                                        if route.request.resource_type in ["image", "media", "font"]:
                                            await route.abort()
                                        else:
                                            await route.continue_()
                                    await page.route("**/*", block_assets)
                                
                                page.on("response", handle_response)
                                
                            # Limpiar videos del producto anterior
                            intercepted_videos.clear()
                            
                            await page.goto(url, wait_until="domcontentloaded", timeout=25000)
                            
                            # Esperar carga del producto (permite resolver verificación humana)
                            loaded = await wait_for_product_load(page)
                            if not loaded:
                                results.append(create_empty_result(code, url, "Error de carga", "Tiempo de espera de página agotado o bloqueado"))
                                continue
                                
                            # Desplazamiento leve para gatillar scripts de lazy loading
                            await page.evaluate("window.scrollTo(0, 300);")
                            await asyncio.sleep(1.5)
                            
                            title = await page.title()
                            desc_el = await page.query_selector(".product-description, .product-detail, .description-content, #product-description")
                            desc = await desc_el.inner_text() if desc_el else ""
                            
                            dom_attrs = await page.evaluate("""() => {
                                const res = {};
                                document.querySelectorAll('.do-entry-item, .attribute-item, .specification-item, .attr-item').forEach(item => {
                                    const k = item.querySelector('.name, .label, .attribute-name')?.innerText.trim().replace(/:$/, '');
                                    const v = item.querySelector('.value, .val, .attribute-value')?.innerText.trim();
                                    if (k && v) res[k] = v;
                                });
                                return res;
                            }""")
                            
                            # Extraer imágenes utilizando todos los selectores y atributos probados
                            gallery_containers = [
                                ".detail-gallery", ".main-image-thumb", ".gallery-info", 
                                ".main-image", ".thumb-list", ".nav-list", "#gallery-container",
                                ".main-layout", ".img-list", ".icbu-shop-gallery", ".detail-gallery-thumbs"
                            ]
                            dom_imgs = set()
                            for container_sel in gallery_containers:
                                container = await page.query_selector(container_sel)
                                if container:
                                    imgs = await container.query_selector_all("img")
                                    for img in imgs:
                                        for attr in ["src", "data-src", "data-lazy-src", "original-src", "data-original-src"]:
                                            val = await img.get_attribute(attr)
                                            clean = clean_alibaba_image_url(val)
                                            if clean:
                                                dom_imgs.add(clean)
                                                
                            # Fallback si no detectó en los contenedores
                            if not dom_imgs:
                                fallback_gallery_selectors = [
                                    ".main-image-thumb-item img", 
                                    ".detail-gallery-thumb-item img", 
                                    "[data-module='MainImage'] img", 
                                    ".main-image img",
                                    ".image-viewer img"
                                ]
                                for sel in fallback_gallery_selectors:
                                    imgs = await page.query_selector_all(sel)
                                    for img in imgs:
                                        for attr in ["src", "data-src", "data-lazy-src", "original-src", "data-original-src"]:
                                            val = await img.get_attribute(attr)
                                            clean = clean_alibaba_image_url(val)
                                            if clean:
                                                dom_imgs.add(clean)
                                                
                            # Extraer videos del DOM
                            dom_videos = set()
                            v_elements = await page.query_selector_all("video, video source")
                            for v_el in v_elements:
                                v_src = await v_el.get_attribute("src")
                                if v_src and ".mp4" in v_src.lower():
                                    if v_src.startswith("//"): v_src = "https:" + v_src
                                    dom_videos.add(v_src)
                                    
                            # Intentar gatillar la carga del reproductor de video
                            try:
                                play_btn = await page.query_selector('.video-icon, .play-icon, .detail-video-active')
                                if play_btn:
                                    await play_btn.click()
                                    await asyncio.sleep(2)
                            except Exception:
                                pass
                                
                            all_videos = list(dom_videos.union(intercepted_videos))
                            
                            raw_parsed = {
                                "title_original": title,
                                "description_original": desc,
                                "attributes_original": dom_attrs or {},
                                "images": list(dom_imgs)[:10],
                                "videos": all_videos
                            }
                        except Exception as e:
                            log_area.text(f"❌ Error con Playwright para {code}: {e}")
                            
                    if not raw_parsed:
                        results.append(create_empty_result(code, url, "Error de carga", "No se pudo extraer la información del producto de Alibaba"))
                        continue
                        
                    # 2. Descarga de imágenes/videos
                    prod_folder = os.path.join(images_zip_dir, code)
                    os.makedirs(prod_folder, exist_ok=True)
                    
                    downloaded_imgs_count = 0
                    downloaded_vids_count = 0
                    
                    if run_images and raw_parsed.get("images"):
                        img_dir = os.path.join(prod_folder, "imagenes")
                        os.makedirs(img_dir, exist_ok=True)
                        for img_idx, img_url in enumerate(raw_parsed["images"], 1):
                            img_bytes, ext = await download_media_bytes(session, img_url, is_video=False)
                            if img_bytes:
                                with open(os.path.join(img_dir, f"foto_{img_idx}{ext}"), "wb") as img_file:
                                    img_file.write(img_bytes)
                                downloaded_imgs_count += 1
                                
                    if run_videos and raw_parsed.get("videos"):
                        vid_dir = os.path.join(prod_folder, "videos")
                        os.makedirs(vid_dir, exist_ok=True)
                        for vid_idx, vid_url in enumerate(raw_parsed["videos"], 1):
                            vid_bytes, ext = await download_media_bytes(session, vid_url, is_video=True)
                            if vid_bytes:
                                with open(os.path.join(vid_dir, f"video_{vid_idx}{ext}"), "wb") as vid_file:
                                    vid_file.write(vid_bytes)
                                downloaded_vids_count += 1

                    # 3. Reformulación con Claude Haiku 4.5
                    ref = None
                    if run_description:
                        ref = await query_anthropic_api(
                            session, anthropic_key, code,
                            raw_parsed["title_original"], raw_parsed["description_original"],
                            raw_parsed["attributes_original"]
                        )
                        
                    if run_description and not ref:
                        estado = "Error de traducción"
                        error_msg = "La API de Anthropic no respondió o devolvió un JSON inválido."
                    else:
                        estado = "Completado"
                        error_msg = ""
                        
                    # 4. Guardar en resultados
                    results.append({
                        "CODIGO": code,
                        "URL_ALIBABA": url,
                        "TITULO_ORIGINAL": raw_parsed.get("title_original", ""),
                        "DESCRIPCION_ORIGINAL": raw_parsed.get("description_original", ""),
                        "CARACTERISTICAS_ORIGINALES": json.dumps(raw_parsed.get("attributes_original", {}), ensure_ascii=False),
                        "TITULO_SHOPIFY": ref.get("titulo_shopify", "") if ref else "",
                        "DESCRIPCION_CORTA": ref.get("descripcion_corta", "") if ref else "",
                        "DESCRIPCION_COMPLETA": ref.get("descripcion_completa", "") if ref else "",
                        "CARACTERISTICAS_EN_PARRAFO": ref.get("caracteristicas_en_parrafo", "") if ref else "",
                        "FICHA_TECNICA": ref.get("ficha_tecnica", "") if ref else "",
                        "ESTADO": estado,
                        "ERROR": error_msg,
                        "IMAGENES_DESCARGADAS": downloaded_imgs_count,
                        "VIDEOS_DESCARGADOS": downloaded_vids_count,
                        "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    })
                    
                    progress_bar.progress((idx + 1) / len(products_to_process))
                            
                # Cerrar el navegador y detener Playwright al terminar todo el procesamiento
                if browser:
                    await browser.close()
                if playwright_obj:
                    await playwright_obj.stop()
                    
        asyncio.run(process_all())
        
        # 5. Guardar Excel final con formato
        excel_out = os.path.join(temp_dir, "reporte_shopify.xlsx")
        df_out = pd.DataFrame(results)
        df_out.to_excel(excel_out, index=False)
        
        try:
            wb = load_workbook(excel_out)
            ws = wb.active
            ws.freeze_panes = "A2"
            for col in ws.columns:
                max_len = 0
                col_letter = col[0].column_letter
                for cell in col:
                    val_str = str(cell.value or '')
                    max_len = max(max_len, len(val_str))
                    if col_letter in ['D', 'E', 'G', 'H', 'I', 'J']:
                        cell.alignment = Alignment(wrap_text=True, vertical="top")
                    else:
                        cell.alignment = Alignment(vertical="top")
                ws.column_dimensions[col_letter].width = min(max(max_len + 3, 10), 50)
            wb.save(excel_out)
        except Exception:
            pass

        # 6. Generar ZIP
        zip_out = None
        if run_images or run_videos:
            zip_out = os.path.join(temp_dir, "material_multimedia.zip")
            with zipfile.ZipFile(zip_out, "w", zipfile.ZIP_DEFLATED) as zf:
                for root, dirs, files in os.walk(images_zip_dir):
                    for file in files:
                        full_path = os.path.join(root, file)
                        rel_path = os.path.relpath(full_path, images_zip_dir)
                        zf.write(full_path, rel_path)

        st.success("🎉 ¡Procesamiento completado con éxito!")
        
        with open(excel_out, "rb") as f:
            st.download_button(
                label="📥 Descargar Excel para Shopify",
                data=f.read(),
                file_name="juguetes_shopify_generados.xlsx",
                mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            )
            
        if zip_out and os.path.exists(zip_out):
            with open(zip_out, "rb") as f:
                st.download_button(
                    label="📥 Descargar ZIP de Fotos/Videos",
                    data=f.read(),
                    file_name="imagenes_videos_productos.zip",
                    mime="application/zip"
                )
                
        st.dataframe(df_out[["CODIGO", "TITULO_SHOPIFY", "ESTADO", "ERROR", "IMAGENES_DESCARGADAS", "VIDEOS_DESCARGADOS"]])

    # Renderizar Footer
    st.markdown('<div class="footer-container">Desarrollado por <span>Gianko <3 🌎</span></div>', unsafe_allow_html=True)

if __name__ == "__main__":
    main()
