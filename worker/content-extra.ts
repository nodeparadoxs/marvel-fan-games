// Curated data for Box Office Duel + Emoji Plot (bonus).
// Grosses are worldwide theatrical totals in $ millions, rounded to the
// nearest million from widely reported figures. Matchups avoid near-ties.

export interface BoxOfficeFilmData { id: string; title: string; year: number; gross: number }

export const BOX_OFFICE_FILMS: BoxOfficeFilmData[] = [
  { id: 'endgame', title: 'Avengers: Endgame', year: 2019, gross: 2799 },
  { id: 'infinity-war', title: 'Avengers: Infinity War', year: 2018, gross: 2052 },
  { id: 'no-way-home', title: 'Spider-Man: No Way Home', year: 2021, gross: 1922 },
  { id: 'avengers', title: 'The Avengers', year: 2012, gross: 1519 },
  { id: 'age-of-ultron', title: 'Avengers: Age of Ultron', year: 2015, gross: 1405 },
  { id: 'black-panther', title: 'Black Panther', year: 2018, gross: 1349 },
  { id: 'deadpool-wolverine', title: 'Deadpool & Wolverine', year: 2024, gross: 1338 },
  { id: 'iron-man-3', title: 'Iron Man 3', year: 2013, gross: 1215 },
  { id: 'civil-war', title: 'Captain America: Civil War', year: 2016, gross: 1153 },
  { id: 'far-from-home', title: 'Spider-Man: Far From Home', year: 2019, gross: 1132 },
  { id: 'captain-marvel', title: 'Captain Marvel', year: 2019, gross: 1131 },
  { id: 'multiverse-of-madness', title: 'Doctor Strange in the Multiverse of Madness', year: 2022, gross: 955 },
  { id: 'homecoming', title: 'Spider-Man: Homecoming', year: 2017, gross: 880 },
  { id: 'ragnarok', title: 'Thor: Ragnarok', year: 2017, gross: 866 },
  { id: 'gotg2', title: 'Guardians of the Galaxy Vol. 2', year: 2017, gross: 863 },
  { id: 'wakanda-forever', title: 'Black Panther: Wakanda Forever', year: 2022, gross: 859 },
  { id: 'venom', title: 'Venom', year: 2018, gross: 856 },
  { id: 'gotg3', title: 'Guardians of the Galaxy Vol. 3', year: 2023, gross: 846 },
  { id: 'deadpool-2', title: 'Deadpool 2', year: 2018, gross: 785 },
  { id: 'deadpool', title: 'Deadpool', year: 2016, gross: 782 },
  { id: 'gotg', title: 'Guardians of the Galaxy', year: 2014, gross: 773 },
  { id: 'love-and-thunder', title: 'Thor: Love and Thunder', year: 2022, gross: 760 },
  { id: 'days-of-future-past', title: 'X-Men: Days of Future Past', year: 2014, gross: 746 },
  { id: 'winter-soldier', title: 'Captain America: The Winter Soldier', year: 2014, gross: 714 },
  { id: 'doctor-strange', title: 'Doctor Strange', year: 2016, gross: 677 },
  { id: 'dark-world', title: 'Thor: The Dark World', year: 2013, gross: 645 },
  { id: 'iron-man-2', title: 'Iron Man 2', year: 2010, gross: 623 },
  { id: 'ant-man-wasp', title: 'Ant-Man and the Wasp', year: 2018, gross: 622 },
  { id: 'logan', title: 'Logan', year: 2017, gross: 619 },
  { id: 'iron-man', title: 'Iron Man', year: 2008, gross: 585 },
  { id: 'ant-man', title: 'Ant-Man', year: 2015, gross: 519 },
  { id: 'quantumania', title: 'Ant-Man and the Wasp: Quantumania', year: 2023, gross: 476 },
  { id: 'thor', title: 'Thor', year: 2011, gross: 449 },
  { id: 'shang-chi', title: 'Shang-Chi and the Legend of the Ten Rings', year: 2021, gross: 432 },
  { id: 'eternals', title: 'Eternals', year: 2021, gross: 402 },
  { id: 'black-widow', title: 'Black Widow', year: 2021, gross: 380 },
  { id: 'first-avenger', title: 'Captain America: The First Avenger', year: 2011, gross: 370 },
  { id: 'incredible-hulk', title: 'The Incredible Hulk', year: 2008, gross: 265 },
  { id: 'the-marvels', title: 'The Marvels', year: 2023, gross: 206 },
  { id: 'spider-verse', title: 'Spider-Man: Into the Spider-Verse', year: 2018, gross: 384 },
  { id: 'across-spider-verse', title: 'Spider-Man: Across the Spider-Verse', year: 2023, gross: 691 },
];

export function boxOfficeFilm(id: string): BoxOfficeFilmData | null {
  return BOX_OFFICE_FILMS.find((f) => f.id === id) || null;
}

export interface EmojiPlot { id: string; emojis: string; title: string; year: number }

export const EMOJI_PLOTS: EmojiPlot[] = [
  { id: 'em-iron-man', emojis: '🤖❤️🔋🏜️', title: 'Iron Man', year: 2008 },
  { id: 'em-avengers', emojis: '🛡️⚡🏹👽🗽', title: 'The Avengers', year: 2012 },
  { id: 'em-gotg', emojis: '🚀🌌🎧🦝🌳', title: 'Guardians of the Galaxy', year: 2014 },
  { id: 'em-ant-man', emojis: '🐜🔬👨‍👧💰', title: 'Ant-Man', year: 2015 },
  { id: 'em-civil-war', emojis: '🛡️💥🤖📜✈️', title: 'Captain America: Civil War', year: 2016 },
  { id: 'em-doctor-strange', emojis: '🩺👐✨🌀🏔️', title: 'Doctor Strange', year: 2016 },
  { id: 'em-ragnarok', emojis: '⚡🔨🏟️👹🌈', title: 'Thor: Ragnarok', year: 2017 },
  { id: 'em-black-panther', emojis: '🐆👑🌍💎⚔️', title: 'Black Panther', year: 2018 },
  { id: 'em-infinity-war', emojis: '🧤💎💎💎👽🌍', title: 'Avengers: Infinity War', year: 2018 },
  { id: 'em-endgame', emojis: '⏳🦸‍♂️💎🔙🏹', title: 'Avengers: Endgame', year: 2019 },
  { id: 'em-captain-marvel', emojis: '✈️🌟🐱👽💥', title: 'Captain Marvel', year: 2019 },
  { id: 'em-no-way-home', emojis: '🕷️🪄🌌🕸️🕸️', title: 'Spider-Man: No Way Home', year: 2021 },
  { id: 'em-shang-chi', emojis: '🥋💍💍🐉🚌', title: 'Shang-Chi and the Legend of the Ten Rings', year: 2021 },
  { id: 'em-eternals', emojis: '🌍👽⏳🦸‍♀️🌋', title: 'Eternals', year: 2021 },
  { id: 'em-wakanda', emojis: '🐆🌊👑🕊️⚔️', title: 'Black Panther: Wakanda Forever', year: 2022 },
  { id: 'em-love-thunder', emojis: '⚡❤️🔨🐐🌈', title: 'Thor: Love and Thunder', year: 2022 },
  { id: 'em-gotg3', emojis: '🦝🚀🐾🌌❤️', title: 'Guardians of the Galaxy Vol. 3', year: 2023 },
  { id: 'em-deadpool-wolverine', emojis: '⚔️🟥🟨🌀🐶', title: 'Deadpool & Wolverine', year: 2024 },
  { id: 'em-winter-soldier', emojis: '🛡️❄️🦾🕵️‍♀️✈️', title: 'Captain America: The Winter Soldier', year: 2014 },
  { id: 'em-homecoming', emojis: '🕷️🏫🦅⛴️🗽', title: 'Spider-Man: Homecoming', year: 2017 },
  { id: 'em-logan', emojis: '🐺👧🌵🚗⚔️', title: 'Logan', year: 2017 },
  { id: 'em-spider-verse', emojis: '🕷️🎨🌌👟💥', title: 'Spider-Man: Into the Spider-Verse', year: 2018 },
];
