import os
import sys
import json
import datetime
import asyncio
import re
import aiohttp
import pandas as pd
from openpyxl import load_workbook
from openpyxl.styles import Alignment

# Cargar .env manualmente si existe en el directorio de trabajo
if os.path.exists(".env"):
    with open(".env", "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, val = line.split("=", 1)
                os.environ[key.strip()] = val.strip().strip('"').strip("'")

# ---------------------------------------------------------------------------
# CONFIGURACIÓN
# ---------------------------------------------------------------------------
PROJECT_DIR = "/Users/gianmarco/code/casamarket-mcp"
SCRATCH_DIR = "/Users/gianmarco/.gemini/antigravity/brain/d9e47c31-fb52-43cb-939f-943f80988c9a/scratch"

desktop_path = os.path.join(os.path.expanduser("~"), "Desktop")
output_dir = os.path.join(desktop_path, "PRODUCTOS_SHOPIFY_COMPLETO")
datos_originales_dir = os.path.join(output_dir, "datos_originales")
excel_output_path = os.path.join(output_dir, "productos_shopify_completo.xlsx")

os.makedirs(output_dir, exist_ok=True)
os.makedirs(datos_originales_dir, exist_ok=True)

# ---------------------------------------------------------------------------
# LLAMADA A LA API DE ANTHROPIC (ASÍNCRONA CON RETRY Y SEMÁFORO)
# ---------------------------------------------------------------------------
async def query_anthropic_api(session: aiohttp.ClientSession, api_key: str, code: str, title_org: str, desc_org: str, attrs_org: dict, sem: asyncio.Semaphore) -> dict:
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
       - "titulo_shopify": Título claro, comercial y natural. Máximo 70 caracteres. No incluyas cantidades mayoristas ni el nombre del proveedor. No uses afirmaciones exageradas no comprobadas como "100% original" o "el mejor".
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
    
    for attempt in range(5):
        async with sem:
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
                    elif resp.status == 429:
                        wait_time = (2 ** attempt) + 3
                        print(f"  ⚠️  [429 Quota] Límite excedido de Anthropic para {code}. Reintentando en {wait_time}s...")
                        await asyncio.sleep(wait_time)
                    else:
                        err_text = await resp.text()
                        print(f"  ❌ Error de API de Anthropic para {code} (status={resp.status}): {err_text}")
                        if resp.status in [400, 401, 403]:
                            return None
                        wait_time = (2 ** attempt) + 2
                        await asyncio.sleep(wait_time)
            except Exception as e:
                print(f"  ❌ Excepción llamando a Anthropic para {code}: {e}")
                await asyncio.sleep(3)
                
    return None

# ---------------------------------------------------------------------------
# LOOP PRINCIPAL
# ---------------------------------------------------------------------------
async def main():
    api_key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    if not api_key:
        print("❌ Error: La variable de entorno ANTHROPIC_API_KEY no está configurada.")
        print("Por favor, colócala en tu archivo .env o expórtala en la terminal.")
        sys.exit(1)

    print("📄 Escaneando archivos temporales raw en el directorio de scratch...")
    raw_files = [f for f in os.listdir(SCRATCH_DIR) if f.endswith("_raw.json")]
    
    if not raw_files:
        print("⚠️ No se encontraron archivos temporales *_raw.json.")
        return

    print(f"📊 Encontrados {len(raw_files)} productos listos para reformular.")
    
    results = []
    
    # Semáforo para limitar la concurrencia a un máximo de 5 peticiones a la vez (con Claude de pago podemos ir más rápido!)
    sem = asyncio.Semaphore(5)
    
    async with aiohttp.ClientSession() as session:
        tasks = []
        file_data_list = []
        
        for file_name in raw_files:
            file_path = os.path.join(SCRATCH_DIR, file_name)
            try:
                with open(file_path, "r", encoding="utf-8") as f:
                    raw_data = json.load(f)
            except Exception as e:
                print(f"⚠️ Error leyendo {file_name}: {e}")
                continue
                
            code = raw_data.get("code")
            url = raw_data.get("url", "")
            estado = raw_data.get("status", "Error de carga")
            error_text = raw_data.get("error", "")
            
            # Verificar si ya existe el JSON final con las reformulaciones para omitirlo e incrementarlo
            final_json_path = os.path.join(datos_originales_dir, f"{code}.json")
            if os.path.exists(final_json_path):
                try:
                    with open(final_json_path, "r", encoding="utf-8") as jf:
                        saved = json.load(jf)
                        if "shopify_reformatted" in saved and saved["shopify_reformatted"]:
                            ref = saved["shopify_reformatted"]
                            results.append({
                                "CODIGO": code,
                                "URL_ALIBABA": url,
                                "TITULO_ORIGINAL": saved.get("title_original", ""),
                                "DESCRIPCION_ORIGINAL": saved.get("description_original", ""),
                                "CARACTERISTICAS_ORIGINALES": json.dumps(saved.get("attributes_original", {}), ensure_ascii=False),
                                "TITULO_SHOPIFY": ref.get("titulo_shopify", ""),
                                "DESCRIPCION_CORTA": ref.get("descripcion_corta", ""),
                                "DESCRIPCION_COMPLETA": ref.get("descripcion_completa", ""),
                                "CARACTERISTICAS_EN_PARRAFO": ref.get("caracteristicas_en_parrafo", ""),
                                "FICHA_TECNICA": ref.get("ficha_tecnica", ""),
                                "ESTADO": "Completado",
                                "ERROR": "",
                                "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                            })
                            print(f"⏩ [OMITIDO] Ya reformulado anteriormente: {code}")
                            continue
                except Exception:
                    pass

            if estado == "Cargado":
                title_org = raw_data.get("title_original", "")
                desc_org = raw_data.get("description_original", "")
                attrs_org = raw_data.get("attributes_original", {})
                
                task = query_anthropic_api(session, api_key, code, title_org, desc_org, attrs_org, sem)
                tasks.append(task)
                file_data_list.append((code, raw_data))
            else:
                results.append({
                    "CODIGO": code,
                    "URL_ALIBABA": url,
                    "TITULO_ORIGINAL": "",
                    "DESCRIPCION_ORIGINAL": "",
                    "CARACTERISTICAS_ORIGINALES": "",
                    "TITULO_SHOPIFY": "",
                    "DESCRIPCION_CORTA": "",
                    "DESCRIPCION_COMPLETA": "",
                    "CARACTERISTICAS_EN_PARRAFO": "",
                    "FICHA_TECNICA": "",
                    "ESTADO": estado,
                    "ERROR": error_text,
                    "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                })
                
        # Ejecutar todas las llamadas a Anthropic
        if tasks:
            print(f"🧠 Reformulando {len(tasks)} productos restantes con la API de Anthropic (Claude Haiku)...")
            api_results = await asyncio.gather(*tasks)
            
            # Procesar los resultados
            for (code, raw_data), ref in zip(file_data_list, api_results):
                url = raw_data.get("url", "")
                title_org = raw_data.get("title_original", "")
                desc_org = raw_data.get("description_original", "")
                attrs_org = raw_data.get("attributes_original", {})
                
                if ref and isinstance(ref, dict):
                    final_json = {
                        **raw_data,
                        "shopify_reformatted": ref
                    }
                    final_json_path = os.path.join(datos_originales_dir, f"{code}.json")
                    with open(final_json_path, "w", encoding="utf-8") as jf:
                        json.dump(final_json, jf, ensure_ascii=False, indent=4)
                    
                    results.append({
                        "CODIGO": code,
                        "URL_ALIBABA": url,
                        "TITULO_ORIGINAL": title_org,
                        "DESCRIPCION_ORIGINAL": desc_org,
                        "CARACTERISTICAS_ORIGINALES": json.dumps(attrs_org, ensure_ascii=False),
                        "TITULO_SHOPIFY": ref.get("titulo_shopify", ""),
                        "DESCRIPCION_CORTA": ref.get("descripcion_corta", ""),
                        "DESCRIPCION_COMPLETA": ref.get("descripcion_completa", ""),
                        "CARACTERISTICAS_EN_PARRAFO": ref.get("caracteristicas_en_parrafo", ""),
                        "FICHA_TECNICA": ref.get("ficha_tecnica", ""),
                        "ESTADO": "Completado",
                        "ERROR": "",
                        "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    })
                    print(f"  ✨ Completada reformulación para {code}.")
                else:
                    results.append({
                        "CODIGO": code,
                        "URL_ALIBABA": url,
                        "TITULO_ORIGINAL": title_org,
                        "DESCRIPCION_ORIGINAL": desc_org,
                        "CARACTERISTICAS_ORIGINALES": json.dumps(attrs_org, ensure_ascii=False),
                        "TITULO_SHOPIFY": "",
                        "DESCRIPCION_CORTA": "",
                        "DESCRIPCION_COMPLETA": "",
                        "CARACTERISTICAS_EN_PARRAFO": "",
                        "FICHA_TECNICA": "",
                        "ESTADO": "Error de traducción",
                        "ERROR": "La API de Anthropic falló o no retornó un JSON válido.",
                        "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                    })
        else:
            print("✨ ¡Todos los productos ya estaban reformulados anteriormente!")

    # Guardar reporte en Excel
    df = pd.DataFrame(results)
    df.to_excel(excel_output_path, index=False)
    
    # Formatear Excel
    try:
        wb = load_workbook(excel_output_path)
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
            
            adjusted_width = min(max(max_len + 3, 10), 50)
            ws.column_dimensions[col_letter].width = adjusted_width
            
        wb.save(excel_output_path)
        print(f"\n📊 Excel final completo formateado en: {excel_output_path}")
        
    except Exception as e:
        print(f"⚠️ Error formateando el Excel: {e}")

if __name__ == "__main__":
    asyncio.run(main())
