# Cymatics Studio

Interface web para gerar padroes de Chladni/cimatica a partir de uma frequencia ou de frequencias dominantes extraidas de uma musica.

## Rodar localmente

```bash
npm run dev
```

Abra:

```text
http://localhost:5177
```

## Ferramentas incluidas

- Gerador visual de placa quadrada no modelo usado no projeto original.
- Gerador visual de placa redonda aproximado pela lei de Chladni para modos circulares.
- Upload de audio com analise FFT no navegador.
- Selecao de trecho da musica por inicio/fim em formato `MM:SS`.
- Tabela de frequencias dominantes com nota aproximada e timestamp de pico.
- Download do padrao gerado em SVG.
- Pagina de documentacao em `docs.html`, com referencia ao artigo original:
  https://ddonle.com/docs/Chladni_Plate.pdf

## Scripts CLI copiados

Os scripts criados antes ficam em `tools/`:

- `tools/generate_chladni_from_frequency.js`
- `tools/extract_music_frequencies.py`
