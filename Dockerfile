# Usar la imagen oficial de Playwright con Python preinstalado
FROM mcr.microsoft.com/playwright/python:v1.45.0-noble

# Directorio de trabajo
WORKDIR /app

# Copiar e instalar requerimientos de python
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Descargar Chromium pre-empaquetado en el contenedor
RUN playwright install chromium

# Copiar todo el código del proyecto al contenedor
COPY . .

# Exponer el puerto por defecto de Streamlit
EXPOSE 8501

# Comando para ejecutar Streamlit en Railway
CMD ["streamlit", "run", "app.py", "--server.port", "8501", "--server.address", "0.0.0.0"]
