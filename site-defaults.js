// The full default content every new couple's site starts with — matches the
// "Dawit & Selam" sample page. Clients edit or replace all of it from their dashboard.

const DEFAULT_STORY_ITEMS = [
  { year: '2021', title: 'A Chance Meeting', text: "Dawit and Selam met at a friend's coffee ceremony in Addis Ababa — a conversation over buna that lasted long after the cups went cold." },
  { year: '2024', title: 'The Proposal', text: 'Under the jacaranda trees of Bahir Dar, Dawit knelt with his grandmother\'s ring, and Selam said yes before he finished the question.' },
  { year: '2026', title: 'Today, Our Wedding', text: 'Surrounded by family, faith, and tradition, we invite you to celebrate the union of two families becoming one.' },
];

const DEFAULT_SCHEDULE_ITEMS = [
  { day: 'Fri', time: '4:00 PM', title: 'Melse (Engagement)', description: 'An intimate gathering of both families to formalize the union.', location: 'Family Residence, Addis Ababa' },
  { day: 'Sat', time: '11:00 AM', title: 'Serege Gebeya', description: 'Traditional gift exchange and blessing ceremony with close family.', location: 'Sheraton Addis' },
  { day: 'Sun', time: '9:00 AM', title: 'Church Ceremony', description: 'The sacred vows, blessed by the church, uniting the couple.', location: 'Bole Medhanealem Church' },
  { day: 'Sun', time: '6:00 PM', title: 'Reception', description: 'An evening of music, dance (eskista!), food, and joyous celebration.', location: 'Skylight Hotel, Addis Ababa' },
];

const DEFAULT_REGISTRY_ITEMS = [
  { title: 'Honeymoon Fund', description: 'Help us start our journey together with a trip to Lalibela and beyond.', bank: 'CBE', account: '1000 2345 6789' },
  { title: 'New Home Fund', description: 'Contribute towards our first home together.', bank: 'Awash', account: '0134 8890 221' },
  { title: 'Charity Gift', description: 'In lieu of gifts, consider a donation in our name to a local children\'s charity.', bank: 'Dashen', account: '3321 7765 010' },
];

const DEFAULT_DRESS_COLORS = [
  { name: 'Emerald', hex: '#0F5132' },
  { name: 'Champagne Gold', hex: '#D4AF37' },
  { name: 'Ivory', hex: '#FCFBF7' },
];

const DEFAULT_GALLERY_IMAGES = [
  { url: 'https://images.unsplash.com/photo-1519225421980-715cb0215aed?q=80&w=800&auto=format&fit=crop', category: 'Coffee Ceremony' },
  { url: 'https://images.unsplash.com/photo-1520854221256-17451cc331bf?q=80&w=800&auto=format&fit=crop', category: 'Family' },
  { url: 'https://images.unsplash.com/photo-1583939003579-730e3918a45a?q=80&w=800&auto=format&fit=crop', category: 'Modern Portraits' },
  { url: 'https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?q=80&w=800&auto=format&fit=crop', category: 'Reception' },
];

const DEFAULT_ACCOMMODATIONS_ITEMS = [
  { name: 'Sheraton Addis', description: 'A short drive from the venue, with a special discounted rate held for our guests — mention our wedding when booking.', address: 'Taitu Street, Addis Ababa', mapQuery: 'Sheraton Addis, Addis Ababa', priceRange: 'From 8,500 ETB / night', link: '' },
  { name: 'Skylight Hotel', description: 'Right next to the reception venue — the easiest option if you would like to walk over on the day.', address: 'Bole Road, Addis Ababa', mapQuery: 'Skylight Hotel Addis Ababa', priceRange: 'From 6,000 ETB / night', link: '' },
  { name: 'Hyatt Regency Addis Ababa', description: 'A comfortable option in the city center with easy access to the airport.', address: 'Meskel Square, Addis Ababa', mapQuery: 'Hyatt Regency Addis Ababa', priceRange: 'From 7,200 ETB / night', link: '' },
];

const DEFAULT_MAP_QUERY = 'Bole Medhanealem Church, Addis Ababa';

module.exports = {
  DEFAULT_FAMILY_LINE: 'Together with their families',
  DEFAULT_RSVP_DEADLINE: 'October 1st',
  DEFAULT_STORY_ITEMS,
  DEFAULT_SCHEDULE_ITEMS,
  DEFAULT_REGISTRY_ITEMS,
  DEFAULT_DRESS_COLORS,
  DEFAULT_GALLERY_IMAGES,
  DEFAULT_ACCOMMODATIONS_ITEMS,
  DEFAULT_MAP_QUERY,
};
