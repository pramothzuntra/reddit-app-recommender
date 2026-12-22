# RentIt: Important Features

RentIt is a Flutter app for renting property in India. Tenants search, shortlist, chat and book visits. Owners post listings, manage enquiries and buy visibility plans.

- **Package ID:** `com.zuntra.rentit`
- **Version:** 1.0.19 (build 19)
- **State management:** Riverpod
- **Main backend:** `rentitbackend-production-5e229ee1.up.railway.app`
- **AI backend:** `ai-backend-phgm.onrender.com`

This document is based on reading the source code. The app was not run, and the backend was not reviewed.

## Property categories

| Category | Browse and filter | Post a listing |
|---|---|---|
| Apartment / house | Yes | Yes |
| PG / hostel | Yes | Yes |
| Flatmates | Yes | Yes |
| Commercial | Yes | Yes |

## Features for tenants

### 1. Sign-in with mobile OTP
Users sign in with a 10-digit mobile number and a one-time password, after accepting the terms. First-time users see onboarding. Visitors can browse, and protected actions send them to sign-in.

Code: `lib/feature/auth/`, `lib/core/auth_guard.dart`

### 2. Home and discovery
The home screen offers category shortcuts, text search and recommendations based on the user and selected city.

Code: `lib/main/rental_home.dart`

### 3. Search, filters and location
- Location search using Google Places and the device location
- Filters for rent, BHK, furnishing, tenant preference, availability, parking and amenities
- Premium filters such as area, property age, floor and bathrooms
- A separate filter set for each category

Code: `lib/Search/`, `lib/ViewDetailsPages/`, `lib/Locations/`

### 4. AI search assistant
A chat assistant for questions about properties, PGs and visits. It accepts typed or spoken input in English, Tamil, Hindi, Telugu and Kannada.

Code: `lib/main/AiSearchSheet.dart`

### 5. Property details
Photos, video, amenities, price and location, with options to call the owner, chat, shortlist or schedule a visit.

Code: `lib/main/PropertyDetails.dart`, `lib/ViewDetailsPages/`

### 6. Shortlist and My Activity
Users can like properties and see saved items and visits in one place. Visits can be cancelled.

Code: `lib/main/MyActivityScreen.dart`, `lib/feature/like/`, `lib/feature/visit/`

### 7. Visit scheduling
Users pick a date and a 30-minute time slot within the owner's available hours.

Code: `lib/screen/visit_scheduler_screen.dart`

### 8. Chat with owners
A chat list and one-to-one conversations. Open chats check for new messages every 5 seconds.

Code: `lib/main/ChatListScreen.dart`, `lib/main/chatscreen.dart`

### 9. Notifications
An in-app notification list with mark as read, mark all as read and delete. No push notification service is set up in the app.

Code: `lib/notification/`

### 10. Share and deep links
Users can share a property with its image and a link. The app can open a property from a link (see known issue 1).

Code: `lib/core/share_utils.dart`, `lib/core/deep_link_handler.dart`

## Features for owners

### 11. Post a property
A step-by-step flow collects property details, location on a map, price, amenities, photos, video, visit schedule and contact details.

Code: `lib/screen/Apartment/`, `lib/screen/Commercial/`, `lib/screen/Flatmate/`, `lib/pg_page/`

### 12. Owner dashboard
Shows active listings, new enquiries, total views and active chats, with shortcuts to add, boost and manage listings.

Code: `lib/main/DashboardScreen.dart`

### 13. Listing management and enquiries
Listings are grouped as All, Active, Inactive and Draft, and by category. Owners can see listing statistics and call people who enquired.

Code: `lib/main/Listingscreen.dart`, `lib/main/enquires.dart`

## Plans and payments

Payments go through **Razorpay**. The server creates the order and verifies the payment.

| Plan type | Price range | What it offers |
|---|---|---|
| Owner plans | ₹1,249 to ₹6,999 | Listing visibility for 30 to 90 days |
| Buyer plans | ₹799 to ₹4,599 | Owner contacts and VIP access |

Add-ons: listing boost with photoshoot (₹750 or ₹1,500), AI video (₹2,000) and 2 extra owner contacts for buyers (₹75).

Code: `lib/main/plans.dart`, `lib/main/buyer_plans.dart`, `lib/main/order_review.dart`

## Account and support
Profile, saved items, language, location, help and support, terms and conditions, and logout.

Code: `lib/screen/account_screen.dart`, `lib/main/Help&Support.dart`

## Known issues to fix

### High priority

1. **Shared links do not match the Android app links.** Sharing sends a `...up.railway.app/property/<id>` link, but [AndroidManifest.xml](android/app/src/main/AndroidManifest.xml) only registers `rentit.in`, `rentit-18-05.onrender.com` and `rentit://`. Shared links will not open the app directly.
2. **iOS permission texts are missing.** [Info.plist](ios/Runner/Info.plist) has no microphone, speech recognition, location or photo library descriptions. iOS closes an app that requests these without them. The `rentit://` link scheme is not registered for iOS either.
3. **Google API key is written into the source.** It appears in the Android manifest and in many Dart files. Restrict it in Google Cloud, then move it to build configuration.
4. **Sensitive data is printed to logs.** OTP responses and the login token are logged with `print`. Remove these before release.
5. **The app sends the payment amount to the server.** Check that the backend calculates the price from the plan and add-ons, and rejects any other amount.

### Medium priority

6. **Premium contact limits are not evident on detail pages.** The pages offer a call button without an app-side plan check. Confirm the backend hides phone numbers from users who are not entitled to them.
7. **The login token is stored in `shared_preferences`.** Secure storage is safer.
8. **Very large screen files.** `rental_home.dart` is about 4,300 lines, and several others exceed 2,000. Splitting them would make changes safer.
9. **Duplicated code.** The backend URL, Razorpay key and similar logic are repeated across files. Move them to shared configuration and services.
10. **Possibly unused files and packages.** Several screens (for example under `OfficeSpace/` and `PG_Hostel/`) appear not to be imported. `socket_io_client`, `record` and `flutter_map` are not imported anywhere.
11. **No tests were found**, and the README is still the Flutter default.
