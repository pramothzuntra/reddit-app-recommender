# Mungo: Important Features

Mungo is a Flutter app for pet owners to find and book pet care services. This document is based on a reading of the app code (version 1.0.0+7). Server behaviour was not tested.

## Core features

### 1. Sign in and onboarding
- Intro screens, then login with mobile number and OTP
- Choose a dog or cat, pick a breed and create a pet profile with a photo
- A saved session opens the home screen directly until the login token expires

### 2. Home
- Pet summary, nearby services and shortcuts to each category
- Search across services
- Live notifications with an unread count
- AI pet assistant chat (Mungo Chat)

### 3. Services and booking

| Service | What the owner can do | Payment today |
|---|---|---|
| Boarding | Search, filter, view details, pick dates and pets | Razorpay |
| Pet sitting | Search, filter, pick dates, time slots and pets | Razorpay |
| Dog walking | Search, filter, pick date, time, duration and pets | Razorpay |
| Grooming | Search, pick services, date, time and pets | No payment step: the booking is created directly |
| Vet | Search, view doctors, pick a slot and pet | Booking not available yet: the app says so and does not charge |

Promo codes can be applied at checkout.

### 4. Managing bookings
- Booking history and booking details
- Cancel a booking
- Rate and review a booking
- Chat with the service provider, including photo and video attachments

### 5. Pet profiles
- Add, edit and delete pets
- Record vaccines and medical conditions (saved on the phone only)

### 6. Account
- Edit profile and profile photo
- Saved service addresses with map and current location (OpenStreetMap)
- Pet Wallet balance and top-up
- Notifications, settings, dark mode, help, privacy policy, terms and logout

## Not finished yet

These screens exist but do not fully work.

| Area | Current behaviour |
|---|---|
| Delete account | Shows "request submitted" but sends nothing |
| Change password | Shows "updated successfully" but changes nothing |
| KYC and bank details | The save buttons do nothing |
| Saved cards | Stored on the phone only; two sample cards appear for new users |
| Saved UPI IDs | Stored on the phone only |
| Vet booking | Not yet supported by the server |

## Fix before release

1. **Wallet top-up takes no payment.** The app sends only an amount to the server. Confirm that the server cannot add money without a verified payment.
2. **Grooming is booked without payment**, although the request is marked as paid by UPI.
3. **iOS permission texts are missing** for camera, photo library and location. iOS closes an app that asks for these without them, and Apple rejects the build.
4. **Android location permission is missing** from the main manifest, so "use current location" will not work.
5. **The Razorpay key is a live key.** Test payments charge real money.
6. **Delete account must work.** Both Apple and Google require it for apps with accounts.

## Technical overview

| Item | Detail |
|---|---|
| Framework | Flutter (Dart); Android package `com.zuntra.mungouser` |
| Server | REST API hosted on Railway |
| Payments | Razorpay |
| Maps and location | flutter_map, OpenStreetMap, geolocator |
| Local storage | shared_preferences |
| Code layout | `lib/` grouped by area: Onboarding, Home, Category, Grooming, Bookings, Profile |

### Code health
- The analyzer reports no errors and 28 warnings (308 issues in total, including style notes).
- The 4 tests pass. They cover data parsing only, not screens or booking flows.
- A shared API client and repositories exist in `lib/core/`, but the screens do not use them and call the server directly.
- Several screen files are very large; the home screen is about 3,700 lines.
