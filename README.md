# Rafi CMS Bot (pilot, v0.17)

Developed by Dr Rafiullah. Contact: drrafiullahtajazai@gmail.com

Android app for the IIUI faculty portal. It adds assessment questions from your Excel plan and fills the result template.

- You log in on the university's own page. The app has no password field.
- **Faculty / CMS** buttons open the two university sites. **Capture** works on both; **Add Qs** works on the Faculty portal only.
- **Desktop view / Mobile view** (bottom of the browser) switches the page between computer and phone layout.
- **Bot / Browser** buttons switch between the two screens. **Add Qs**: open the course in Class Planning (Assessments tab), then tap it. It first asks before finalising any assessment (this cannot be undone), then goes through each one and adds the missing questions. Existing questions are not changed.
- It never presses Confirm questions, uploads or submits.
- No student data belongs in this repository.

Build: GitHub > Actions > Build APK > download `rafi-cms-bot-apk`.
