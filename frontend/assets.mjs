import sharp from 'sharp'
for (const name of ['groceries', 'neighbourhood']) {
  await sharp('../assets/' + name + '.png')
    .webp({ quality: 91, effort: 5 })
    .toFile('public/' + name + '.webp')
}
