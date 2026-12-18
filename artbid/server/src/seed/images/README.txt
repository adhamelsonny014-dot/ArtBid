Seed artworks. manifest.json lists every image with its title, artist, year, medium, the museum holding the
original, and the image credit/source. All images are public domain: from Wikimedia Commons (public-domain
files) and the Cleveland Museum of Art Open Access collection (CC0).

`npm run seed` turns each entry into an auction lot (image stored as BSON BinData) and gives every painter
an artist account. Delete manifest.json to fall back to generated abstract images.
