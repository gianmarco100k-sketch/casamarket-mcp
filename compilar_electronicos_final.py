import os
import json
import datetime
import pandas as pd
from openpyxl import load_workbook
from openpyxl.styles import Alignment

# ---------------------------------------------------------------------------
# CONFIGURACIÓN DE RUTAS
# ---------------------------------------------------------------------------
desktop_path = os.path.join(os.path.expanduser("~"), "Desktop")
output_dir = os.path.join(desktop_path, "JUGUETES_ELECTRONICOS_SHOPIFY")
datos_originales_dir = os.path.join(output_dir, "datos_originales")
excel_output_path = os.path.join(output_dir, "juguetes_electronicos_shopify.xlsx")

os.makedirs(output_dir, exist_ok=True)
os.makedirs(datos_originales_dir, exist_ok=True)

# Rutas temporales de los subagentes
SUBAGENT_PATHS = [
    "/Users/gianmarco/.gemini/antigravity/scratch/JUGUETES_ELECTRONICOS_SHOPIFY/datos_originales",
    "/Users/gianmarco/.gemini/antigravity/brain/9633c0dd-46d2-4efe-a741-b3fd9f7d81a4/scratch/datos_originales",
    "/Users/gianmarco/.gemini/antigravity/brain/e36013d9-8b92-4b14-8e3d-ef5e5b5004fa/scratch/juguetes_electronicos_output",
    "/Users/gianmarco/.gemini/antigravity/brain/53c0506c-9870-4516-8d7f-5a537cbcd4cc/scratch/datos_originales",
    "/Users/gianmarco/.gemini/antigravity/brain/caeb8927-1003-4b42-bbab-968870fd6e84/scratch"
]

# Carpeta con los raw originales (por si necesitamos URLs o datos brutos)
RAW_DIR = "/Users/gianmarco/.gemini/antigravity/brain/d9e47c31-fb52-43cb-939f-943f80988c9a/scratch/juguetes_electronicos"

def main():
    print("🔍 Recopilando JSONs traducidos de los 5 subagentes...")
    
    # 1. Buscar todos los archivos JSON generados por los subagentes
    json_data_map = {}
    
    for folder in SUBAGENT_PATHS:
        if not os.path.exists(folder):
            continue
        for file_name in os.listdir(folder):
            if file_name.endswith(".json"):
                code = file_name[:-5]
                # Evitar leer archivos de metadatos o temporales
                if code.endswith("_raw"):
                    continue
                file_path = os.path.join(folder, file_name)
                try:
                    with open(file_path, "r", encoding="utf-8") as f:
                        data = json.load(f)
                        json_data_map[code] = data
                except Exception as e:
                    print(f"⚠️ Error leyendo {file_path}: {e}")
                    
    print(f"📦 Encontrados {len(json_data_map)} JSONs de productos traducidos.")
    
    # 2. Escanear todos los archivos raw originales para armar la lista completa (incluyendo errores)
    raw_files = [f for f in os.listdir(RAW_DIR) if f.endswith("_raw.json")]
    
    results = []
    
    for file_name in raw_files:
        file_path = os.path.join(RAW_DIR, file_name)
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                raw_data = json.load(f)
        except Exception as e:
            print(f"⚠️ Error leyendo raw {file_name}: {e}")
            continue
            
        code = raw_data.get("code")
        url = raw_data.get("url", "")
        estado = raw_data.get("status", "Error de carga")
        error_text = raw_data.get("error", "")
        
        # Obtener los datos reformulados
        ref = None
        if code in json_data_map:
            # Escribir el archivo JSON final en el Escritorio
            final_json_path = os.path.join(datos_originales_dir, f"{code}.json")
            with open(final_json_path, "w", encoding="utf-8") as jf:
                json.dump(json_data_map[code], jf, ensure_ascii=False, indent=4)
                
            ref = json_data_map[code].get("shopify_reformatted")
            
        if estado == "Cargado" and ref:
            results.append({
                "CODIGO": code,
                "URL_ALIBABA": url,
                "TITULO_ORIGINAL": raw_data.get("title_original", ""),
                "DESCRIPCION_ORIGINAL": raw_data.get("description_original", ""),
                "CARACTERISTICAS_ORIGINALES": json.dumps(raw_data.get("attributes_original", {}), ensure_ascii=False),
                "TITULO_SHOPIFY": ref.get("titulo_shopify", ""),
                "DESCRIPCION_CORTA": ref.get("descripcion_corta", ""),
                "DESCRIPCION_COMPLETA": ref.get("descripcion_completa", ""),
                "CARACTERISTICAS_EN_PARRAFO": ref.get("caracteristicas_en_parrafo", ""),
                "FICHA_TECNICA": ref.get("ficha_tecnica", ""),
                "ESTADO": "Completado",
                "ERROR": "",
                "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            })
        else:
            # Producto con error (o sin traducción)
            results.append({
                "CODIGO": code,
                "URL_ALIBABA": url,
                "TITULO_ORIGINAL": raw_data.get("title_original", "") if estado == "Cargado" else "",
                "DESCRIPCION_ORIGINAL": raw_data.get("description_original", "") if estado == "Cargado" else "",
                "CARACTERISTICAS_ORIGINALES": json.dumps(raw_data.get("attributes_original", {}), ensure_ascii=False) if estado == "Cargado" else "",
                "TITULO_SHOPIFY": "",
                "DESCRIPCION_CORTA": "",
                "DESCRIPCION_COMPLETA": "",
                "CARACTERISTICAS_EN_PARRAFO": "",
                "FICHA_TECNICA": "",
                "ESTADO": estado,
                "ERROR": error_text if error_text else "Fallo en traducción o no disponible",
                "FECHA_PROCESAMIENTO": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            })
            
    # Guardar reporte final en Excel
    df = pd.DataFrame(results)
    df.to_excel(excel_output_path, index=False)
    print(f"✍️ Reporte preliminar guardado en {excel_output_path}")
    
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
                
                # Configurar ajuste de texto para las descripciones y fichas técnicas
                if col_letter in ['D', 'E', 'G', 'H', 'I', 'J']:  
                    cell.alignment = Alignment(wrap_text=True, vertical="top")
                else:
                    cell.alignment = Alignment(vertical="top")
            
            adjusted_width = min(max(max_len + 3, 10), 50)
            ws.column_dimensions[col_letter].width = adjusted_width
            
        wb.save(excel_output_path)
        print(f"🎉 ¡Excel final formateado con éxito en: {excel_output_path}!")
        
    except Exception as e:
        print(f"⚠️ Error formateando el Excel: {e}")

if __name__ == "__main__":
    main()
