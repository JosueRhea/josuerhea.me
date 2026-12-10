/**
 * Everything personal lives here. Coordinates are [longitude, latitude].
 *
 * Photos: drop files in /public/photos and set `src` (e.g. '/photos/lake.jpg').
 * Until then each moment shows an illustrated placeholder.
 */

export type LonLat = [number, number]

export const site = {
  name: 'Josue Rhea',
  // TODO: real links / handles
  email: 'hello@josuerhea.me',
  socials: [
    { label: 'Instagram', href: 'https://instagram.com/' },
    { label: 'X', href: 'https://x.com/' },
    { label: 'GitHub', href: 'https://github.com/' },
  ],
}

export const home = {
  name: 'Las Vegas',
  region: 'Santa Bárbara, Honduras',
  coords: [-88.0747, 14.8765] as LonLat,
}

export type Moment = {
  caption: string
  /** square crop, used for the stamp on the back */
  stamp: string
  /** 3:2 crop for the postcard front */
  card: string
  /** when the photo was taken (from the photo itself) */
  date: string
  /** the handwritten note on the back of the postcard */
  note: string
}

// Real photos live in /public/photos (metadata stripped). They orbit the town as postcards.
// Notes are drafts based on what's in each photo — rewrite them in your own words.
export const moments: Moment[] = [
  {
    caption: "hi, that's me",
    stamp: '/photos/me.jpg',
    card: '/photos/pc-me.jpg',
    date: '2026-11-14',
    note: "Hi! I'm Josue. Flip through these postcards — this is the part where I show you around.",
  },
  {
    caption: 'the hills around town',
    stamp: '/photos/hills.jpg',
    card: '/photos/pc-hills.jpg',
    date: '2026-08-30',
    note: 'Blue sky, big clouds, green hills in every direction. This is what home looks like from up the street.',
  },
  {
    caption: 'out on the water',
    stamp: '/photos/kayak.jpg',
    card: '/photos/pc-kayak.jpg',
    date: '2026-09-27',
    note: 'Out on the water, paddle in hand. The thumbs up says everything.',
  },
  {
    caption: 'the whole group',
    stamp: '/photos/group.jpg',
    card: '/photos/pc-group.jpg',
    date: '2026-09-27',
    note: 'Same day as the kayak — the whole group lined up under the trees. Sun, shade and good company.',
  },
  {
    caption: 'good people',
    stamp: '/photos/friends.jpg',
    card: '/photos/pc-friends.jpg',
    date: '2026-11-07',
    note: 'Cake, flowers and the whole crew in one frame. Nights like this are the point.',
  },
  {
    caption: 'desk + guitar',
    stamp: '/photos/desk.jpg',
    card: '/photos/pc-desk.jpg',
    date: '2026-10-25',
    note: 'Laptop on, guitar within reach, window open. My kind of corner.',
  },
  {
    caption: 'late nights, good company',
    stamp: '/photos/night.jpg',
    card: '/photos/pc-night.jpg',
    date: '2026-10-15',
    note: 'Plastic chairs, a street light and good company. Some of the best nights look exactly like this.',
  },
  {
    caption: 'mirror selfie',
    stamp: '/photos/selfie.jpg',
    card: '/photos/pc-selfie.jpg',
    date: '2026-11-28',
    note: 'Every set of postcards needs one obligatory mirror selfie. Here is mine.',
  },
]
