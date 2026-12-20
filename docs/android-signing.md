# Assinatura permanente no Android

O pacote de distribuição agora é **app.clarals.miaupaciencia** (Android 8.0+).
A primeira versão dessa linha é 0.1.0 (código 4). Nas próximas versões, mantenha
o pacote e o mesmo certificado, aumente sempre o versionCode e atualize a
versionName em src/AndroidManifest.xml. Nunca lance um APK de teste ou de
depuração para esse pacote. A primeira instalação da linha oficial fica
separada dos protótipos e não importa as partidas antigas. Não desinstale
uma prévia para tentar transferir o progresso.

## Preparar uma vez

Em um computador seguro e fora do repositório, use o JDK para criar a chave.
O keytool pede a senha sem colocá-la no histórico de comandos; guarde-a em um
gerenciador de senhas. Guarde também cópias privadas do PKCS12 em dois locais
seguros. Sem essa chave, não será possível atualizar a instalação.

~~~sh
umask 077
keytool -genkeypair -storetype PKCS12 -keystore miau-paciencia.p12 \
  -alias miau-paciencia -keyalg RSA -keysize 3072 -validity 10000 \
  -dname 'CN=Miau Paciencia'
keytool -exportcert -storetype PKCS12 -keystore miau-paciencia.p12 \
  -alias miau-paciencia | sha256sum
base64 -w0 miau-paciencia.p12 > miau-paciencia.privado.b64
~~~

No GitHub, proteja a branch main (exija PR e checks). Em
**Settings → Environments**, crie **android-signing**, restrinja a implantação
à branch main e configure uma revisão obrigatória se o plano do repositório
permitir e o fluxo de revisão estiver disponível. Adicione:

| Tipo | Nome | Valor |
| --- | --- | --- |
| Secret | MIAU_PACIENCIA_KEYSTORE_B64 | Conteúdo do arquivo privado .b64 |
| Secret | MIAU_PACIENCIA_STORE_PASSWORD | Senha do PKCS12 |
| Variable | MIAU_PACIENCIA_KEY_ALIAS | miau-paciencia |
| Variable | MIAU_PACIENCIA_CERT_SHA256 | 64 dígitos do certificado mostrado pelo sha256sum |

Não envie chave, senha ou base64 por chat e não coloque no Git. Base64 não é
criptografia. Apague o arquivo intermediário .b64 depois de cadastrar o
segredo; não apague as cópias seguras do PKCS12.

## Publicação automática no GitHub

Uma versão nova no manifesto da **main protegida** faz o workflow **Android APK** verificar a assinatura, criar a tag no commit exato e publicar o APK e o checksum em **Releases**. Também é possível acionar **Actions → Android APK → Run workflow** na **main**. Sem credenciais válidas, não cria tag. O teste de PR usa chave descartável e não publica.

A primeira entrega se chama **Miau-Paciencia-v0.1.0.apk** e aparece como **Miau Paciência** no Android. Uma tag ou release existente não é sobrescrita. Se houver falha após criar a tag, confira o run antes de remover qualquer rascunho. Não desinstale a edição permanente para atualizar.

O hash .apk.sha256 detecta alterações no arquivo baixado; ele não é a impressão
digital do certificado. O build exige ambos os controles e verifica o APK
para Android a partir do nível 26.
