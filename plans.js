// Subscription plans — prices in ETB, one-time payment valid for 1 year of hosting.
const PLANS = {
  essential: {
    key: 'essential',
    name: 'Essential',
    amount: 5000,
    period: '1 year',
    features: [
      'Bilingual site (English / አማርኛ)',
      'Up to 150 guests',
      'RSVP + digital guest book',
      'Countdown, our-story timeline & schedule',
      'Email support',
    ],
  },
  premium: {
    key: 'premium',
    name: 'Premium',
    amount: 9000,
    period: '1 year',
    features: [
      'Everything in Essential',
      'Up to 400 guests',
      'Photo gallery with lightbox',
      'QR code check-in for the day of',
      'Custom brand colors',
      'Priority email + chat support',
    ],
  },
  deluxe: {
    key: 'deluxe',
    name: 'Deluxe',
    amount: 15000,
    period: '1 year',
    features: [
      'Everything in Premium',
      'Unlimited guests',
      'Custom domain support',
      'Gift registry & dress-code page',
      'Dedicated onboarding call',
    ],
  },
};

module.exports = PLANS;
