# Site vitrine Bazila

Static preview. Deploy the contents of `public/` to the web server. No build or installation required.

Local preview: `python -m http.server 8080 --directory public`.

Hostinger URL: https://vitrine-bazila.2-24-110-184.sslip.io
Workflow: `.github/workflows/deploy-vitrine.yml`, using existing STAGING_HOST and STAGING_SSH_KEY secrets.

The support and account deletion forms post to the API (`POST /v1/public/contact`, origin allowed by `VITRINE_ORIGINS`) and become support tickets in the admin. The company address and registration still need to be added to the legal pages; store URLs remain unconfirmed. The demo banner and robots.txt identify the preview.

Photos: Habib houndekindo, RURAL WOMEN FEEDING THE WORLD; Thiam Babel Design, De retour au marché avec un sachet de légumes à la main; Francis Tapon, Senegalese women selling mangoes and other fruits. Wikimedia Commons, CC BY-SA 4.0. CSS display cropping. Font licenses included. Client-provided logo and original Bazila prototype captures.

Public domain: https://bazila.sn ; www redirects to the primary domain. DNS A records must point to 2.24.110.184. Mail DNS entries remain managed by OVH.
