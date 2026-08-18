// Subscription plan — prices in ETB, one-time payment valid for 1 year of hosting.
// Shimehub has a single plan: every client gets full access to every feature.
const PLANS = {
  full: {
    key: 'full',
    name: 'Shimehub Full Access',
    amount: 25000,
    period: '1 year',
    features: [
      'Bilingual site (English / አማርኛ)',
      'Unlimited guests',
      'RSVP + digital guest book',
      'Countdown, our-story timeline & schedule',
      'Photo gallery with lightbox',
      'Accommodations page with maps for every hotel',
      'Gift registry & dress-code page',
      'Custom brand colors',
      'QR code check-in for the day of',
      'Priority support',
      'Everything Shimehub offers — no add-ons, no upsells',
    ],
  },
};

module.exports = PLANS;
