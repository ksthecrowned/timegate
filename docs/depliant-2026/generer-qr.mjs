// Régénère le QR code : npm i @lglab/react-qr-code react react-dom puis node generer-qr.mjs (dans ce dossier).
// Garder les cadres des coins carrés et tout le code en bleu nuit : arrondis ou clairs, certains lecteurs échouent.
import { readFileSync, writeFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ReactQRCode } from '@lglab/react-qr-code'

const URL_WHATSAPP = 'https://wa.me/242065152374'
const symbole = readFileSync(process.env.SYMBOLE ?? '../marque/symbole-couleur.svg')
const svg = renderToStaticMarkup(
  createElement(ReactQRCode, {
    value: URL_WHATSAPP,
    size: 512,
    level: 'Q',
    marginSize: 0,
    background: 'transparent',
    dataModulesSettings: { color: '#0b1f4b', style: 'rounded' },
    finderPatternOuterSettings: { color: '#0b1f4b', style: 'square' },
    finderPatternInnerSettings: { color: '#0b1f4b', style: 'rounded' },
    imageSettings: {
      src: `data:image/svg+xml;base64,${symbole.toString('base64')}`,
      width: 92,
      height: 92,
      excavate: true,
    },
  }),
)
writeFileSync(process.env.SORTIE ?? 'assets/qr-whatsapp.svg', svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/(xmlns="[^"]+") (.*?)xmlns="[^"]+"/, '$1 $2') + '\n')
