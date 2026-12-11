// PMS responses for scripts/test-pms.ts and scripts/test-pms-sync.ts.
// Hospitable and Hostaway fixtures copy the shape of real responses seen in
// December 2026 (names, texts, ids and codes replaced). Guesty's listing and
// reservation shapes follow its API docs; its review contents are not
// documented, so that fixture is Airbnb's own review format and is marked as
// an assumption.

export const hospitableProperty = {
  id: "11111111-aaaa-4bbb-8ccc-000000000001",
  name: "Maple",
  public_name: "Bright Maple House",
  address: { number: null, street: "1 Example Lane", city: "Springfield", state: "IL", postcode: "60000", country: "US", country_name: "United States", display: "1 Example Lane, Springfield, IL, 60000, US" },
  timezone: "-0600",
  listed: true,
  currency: "USD",
  summary: "Bright three bedroom home.",
  description: "Renovated single family home with a large yard.",
  checkin: "16:00",
  checkout: "11:00",
  amenities: ["ac", "free_on_premise_parking", "wifi"],
  capacity: { max: 6, bedrooms: 3, beds: 4, bathrooms: 1.5 },
  property_type: "house",
  room_type: "Entire Home",
  house_rules: { pets_allowed: true, smoking_allowed: false, events_allowed: false, children_allowed: true, infants_allowed: true },
  listings: [
    { platform: "homeaway", platform_id: "321.1111111.2222222", platform_user_id: "x", platform_picture: null, co_hosts: [] },
    { platform: "airbnb", platform_id: "700000000000000001", platform_user_id: "1", platform_picture: null, co_hosts: [] },
    { platform: "direct", platform_id: "b30a6437-0000-0000-0000-000000000000", platform_user_id: "y", platform_picture: null, co_hosts: [] },
  ],
  details: {
    space_overview: "Renovated single family home.",
    guest_access: "Entire home",
    additional_rules: "No parties. Quiet hours after 22:00.",
    wifi_name: "MapleNet",
    wifi_password: "maple-pass-1",
  },
};

export const hospitableReservations = [
  {
    id: "22222222-aaaa-4bbb-8ccc-000000000001",
    code: "HMAAAA1111",
    platform: "airbnb",
    platform_id: "HMAAAA1111",
    booking_date: "2026-08-03T02:16:53Z",
    arrival_date: "2026-09-19T00:00:00-05:00",
    departure_date: "2026-09-26T00:00:00-05:00",
    check_in: "2026-09-19T16:00:00-05:00",
    check_out: "2026-09-26T11:00:00-05:00",
    nights: 7,
    stay_type: "guest_stay",
    reservation_status: { current: { category: "accepted", sub_category: null }, history: [] },
    guests: { total: 2, adult_count: 2, child_count: 0, infant_count: 0, pet_count: 0 },
    guest: { id: "1", first_name: "Paula", last_name: "Example", email: null, phone_numbers: [] },
    status: "accepted",
  },
  {
    id: "22222222-aaaa-4bbb-8ccc-000000000002",
    code: "HMBBBB2222",
    platform: "airbnb",
    platform_id: "HMBBBB2222",
    arrival_date: "2026-09-04T00:00:00-05:00",
    departure_date: "2026-09-07T00:00:00-05:00",
    reservation_status: { current: { category: "cancelled", sub_category: null }, history: [] },
    guests: { total: 6 },
    guest: { first_name: "Lana", last_name: "Sample" },
    status: "cancelled",
  },
  {
    id: "22222222-aaaa-4bbb-8ccc-000000000003",
    code: "4455667788",
    platform: "booking",
    platform_id: "4455667788",
    arrival_date: "2026-10-01T00:00:00-05:00",
    departure_date: "2026-10-03T00:00:00-05:00",
    reservation_status: { current: { category: "accepted", sub_category: null } },
    guests: { total: 2 },
    guest: { first_name: "Ben", last_name: "Booker" },
    status: "accepted",
  },
];

export const hospitableReviews = [
  {
    id: "33333333-aaaa-4bbb-8ccc-000000000001",
    platform: "airbnb",
    public: { rating: 2, rating_platform_original: "2.00", review: "Polite host but the promised cleaning never came.", response: "Thank you for the feedback." },
    private: { feedback: "Please add a grab bar in the tub.", detailed_ratings: [{ type: "cleanliness", rating: 2, comment: null }, { type: "staff", rating: 0, comment: null }] },
    reviewed_at: "2026-10-07T19:32:38+00:00",
    responded_at: "2026-10-12T13:15:22+00:00",
    can_respond: false,
    reservation: { id: "22222222-aaaa-4bbb-8ccc-000000000001", code: "HMAAAA1111", check_in: "2026-09-19T16:00:00-05:00", check_out: "2026-09-26T11:00:00-05:00" },
    guest: { first_name: "Paula", last_name: "Example" },
  },
  {
    id: "33333333-aaaa-4bbb-8ccc-000000000002",
    platform: "airbnb",
    public: { rating: 5, rating_platform_original: "5.00", review: "Spotless and cozy.", response: null },
    private: { feedback: null, detailed_ratings: [] },
    reviewed_at: "2026-11-17T15:31:13+00:00",
    responded_at: null,
    can_respond: true,
    reservation: { id: "x", code: "HMCCCC3333" },
  },
];

export const hostawayListing = {
  id: 420832,
  name: "Golf",
  internalListingName: "GOLF",
  externalListingName: "Pearl of the Mountains",
  description: "Large chalet with a mountain view.",
  city: "Mont-Example",
  state: "QC",
  country: "Canada",
  personCapacity: 10,
  bedroomsNumber: 4,
  bathroomsNumber: 2,
  bedsNumber: 6,
  checkInTimeStart: 17,
  checkOutTime: 11,
  wifiUsername: "ChaletNet",
  wifiPassword: "chalet-pass",
  doorSecurityCode: "4821",
  airbnbListingUrl: "https://www.airbnb.com/rooms/800000000000000002",
  listingAmenities: [{ id: 1, amenityId: 2 }],
};

export const hostawayReservations = [
  { id: 46063065, listingMapId: 420832, channelId: 2018, channelName: "airbnbOfficial", reservationId: "HMDDDD4444", channelReservationId: "HMDDDD4444", status: "new", arrivalDate: "2026-11-10", departureDate: "2026-11-15", guestName: "Jacob Example", numberOfGuests: 5 },
  { id: 46063066, listingMapId: 420832, channelId: 2018, channelName: "airbnbOfficial", reservationId: "420830-guest-1-confirmation-HMEEEE5555", status: "cancelled", arrivalDate: "2026-12-01", departureDate: "2026-12-04", guestFirstName: "Mia", guestLastName: "Test", numberOfGuests: 2 },
  { id: 46063067, listingMapId: 420832, channelId: 2005, channelName: "bookingcom", reservationId: "5566778899", status: "new", arrivalDate: "2026-12-10", departureDate: "2026-12-12", guestName: "Bo King", numberOfGuests: 2 },
  { id: 46063068, listingMapId: 420832, channelId: 2000, channelName: "direct", status: "ownerStay", arrivalDate: "2026-12-20", departureDate: "2026-12-22", guestName: "Owner" },
];

const hostawayCategories = (r: number) =>
  ["accuracy", "checkin", "cleanliness", "communication", "location", "value"].map((category, i) => ({ id: i, reviewId: 1, rating: r, comment: null, category }));

export const hostawayReviews = [
  { id: 28164863, listingMapId: 420832, reservationId: 46063065, reviewerName: "Jacob", channelId: 2018, type: "guest-to-host", status: "published", rating: 10, externalReservationId: "HMDDDD4444", publicReview: "Incredible stay with a mountain view.", privateFeedback: "Thanks for the upgrade.", revieweeResponse: null, isCancelled: 0, submittedAt: "2026-11-16 21:40:26", reviewCategory: hostawayCategories(10), channelReservationId: "420830-guest-1-confirmation-HMDDDD4444", guestName: "Jacob Example" },
  { id: 28164892, listingMapId: 420832, reservationId: 46063099, reviewerName: "Julie", channelId: 2018, type: "guest-to-host", status: "published", rating: 6, externalReservationId: "HMFFFF6666", publicReview: "Functional but many things were broken.", privateFeedback: null, revieweeResponse: "We are sorry.", isCancelled: 0, submittedAt: "2026-11-01 22:09:36", reviewCategory: hostawayCategories(6), guestName: "Julie Sample" },
  { id: 28164900, listingMapId: 420832, channelId: 2018, type: "host-to-guest", status: "published", rating: 10, publicReview: "Great guests.", submittedAt: "2026-11-16 10:00:00" },
  { id: 28164901, listingMapId: 420832, channelId: 2018, type: "guest-to-host", status: "published", rating: 7, publicReview: "Odd score.", submittedAt: "2026-11-05 10:00:00", guestName: "Odd Score" },
  { id: 28164902, listingMapId: 420832, channelId: 2005, type: "guest-to-host", status: "published", rating: 8, publicReview: "Nice place.", submittedAt: "2026-11-06 10:00:00", guestName: "Bo King" },
];

export const guestyListing = {
  _id: "64f000000000000000000001",
  nickname: "Lake 2B",
  title: "Lakeview loft",
  accommodates: 4,
  bedrooms: 2,
  bathrooms: 1,
  beds: 2,
  amenities: ["Wifi", "Kitchen"],
  address: { full: "2 Lake Rd, Lakeside, Ontario, Canada", city: "Lakeside", state: "Ontario", country: "Canada" },
  publicDescription: { summary: "A loft by the lake.", houseRules: "No smoking." },
  defaultCheckInTime: "15:00",
  defaultCheckOutTime: "11:00",
  checkInInstructions: { primaryCheckIn: "DOOR_CODE", notes: "Code is 9911" },
  integrations: [{ platform: "airbnb2", externalAccountId: "acc", fetchRequests: [{ externalListingIds: ["900000000000000003"] }], airbnb2: { credentials: { accessToken: "never-read" } } }],
};

export const guestyReservations = [
  { _id: "r1", confirmationCode: "HMGGGG7777", status: "confirmed", checkInDateLocalized: "2026-11-20", checkOutDateLocalized: "2026-11-23", listingId: "64f000000000000000000001", guest: { fullName: "Gina Guest" }, guestsCount: 3, integration: { platform: "airbnb2" } },
  { _id: "r2", confirmationCode: "GY-123", status: "confirmed", checkInDateLocalized: "2026-11-25", checkOutDateLocalized: "2026-11-27", listingId: "64f000000000000000000001", guest: { fullName: "Direct Dan" }, source: "manual" },
  { _id: "r3", confirmationCode: "HMHHHH8888", status: "inquiry", checkInDateLocalized: "2026-12-25", checkOutDateLocalized: "2026-12-27", listingId: "64f000000000000000000001", guest: { fullName: "Ian Inquiry" }, integration: { platform: "airbnb2" } },
];

// ASSUMPTION: rawReview in Airbnb's own review format (Guesty doesn't document it).
export const guestyReviews = [
  { _id: "v1", channelId: "airbnb2", listingId: "64f000000000000000000001", externalReservationId: "HMGGGG7777", createdAt: "2026-11-24T10:00:00Z", rawReview: { overall_rating: 4, public_review: "Lovely loft, a bit noisy.", private_feedback: "Fix the window.", reviewer_role: "guest" } },
  { _id: "v2", channelId: "airbnb2", listingId: "64f000000000000000000001", createdAt: "2026-11-24T10:00:00Z", rawReview: { reviewer_role: "host", overall_rating: 5, public_review: "Great guest." } },
  { _id: "v3", channelId: "airbnb2", listingId: "64f000000000000000000001", createdAt: "2026-11-25T10:00:00Z", rawReview: { stars: "4/5", text: "Unknown layout." } },
];
