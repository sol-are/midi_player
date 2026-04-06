/**
 * Simple icon generator script
 * In production, use a proper icon generator or design tool
 */

const fs = require('fs')
const path = require('path')

const sizes = [192, 512]

sizes.forEach(size => {
  const svg = `
<svg width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">
  <rect width="${size}" height="${size}" fill="#3b82f6"/>
  <text 
    x="50%" 
    y="50%" 
    font-size="${size * 0.4}" 
    font-family="Arial, sans-serif" 
    font-weight="bold" 
    fill="white" 
    text-anchor="middle" 
    dominant-baseline="middle"
  >
    M
  </text>
</svg>
  `.trim()

  const outputPath = path.join(__dirname, '..', 'public', `icon-${size}.svg`)
  fs.writeFileSync(outputPath, svg)
  console.log(`Generated ${outputPath}`)
})

console.log('\n⚠️  Note: SVG icons generated. For production, convert to PNG using:')
console.log('   - Online tools like CloudConvert')
console.log('   - CLI tools like ImageMagick/Inkscape')
console.log('   - Or use a design tool like Figma\n')

