// Contrasenas demasiado conocidas o demasiado simples para aceptarlas como CLAVE NUEVA (alta, restablecimiento y cambio propio).
// El login no la usa: quien ya tiene una clave anterior debe poder entrar para cambiarla.
//
// Es una lista corta, escrita a mano, de las claves que mas se prueban primero (en espanol y en ingles) y de palabras que
// alguien del estudio elegiria por costumbre. No pretende ser exhaustiva: es una barrera contra lo obvio, no un diccionario.
// Se compara sin mayusculas ni tildes y tambien sin los digitos o simbolos del final, para que "Contrasena2026!" caiga igual
// que "contrasena".
const COMUNES = new Set(
  `123456 1234567 12345678 123456789 1234567890 0123456789 987654321 87654321 111111 000000 121212 123123 654321 666666 112233
   123321 123qwe 1q2w3e 1q2w3e4r 1q2w3e4r5t q1w2e3r4 qwerty qwertyui qwertyuiop qwerty123 qwertyuiopasdfghjkl asdfgh asdfghjkl
   asdf1234 zxcvbn zxcvbnm abc123 abcd1234 abcdefgh abcdefghi abcdefghij password passw0rd p4ssword p4ssw0rd pass1234 password1
   password12 password123 contrasena contrasena1 contrasena123 contrasenia clave clave123 clave1234 claves mipassword micontrasena
   miclave mi-clave mi_clave mipass secreto secret secret123 admin admin123 admin1234 administrador administrator administrador123
   root toor test test123 test1234 prueba prueba123 prueba1234 usuario usuario123 user user123 guest invitado login letmein welcome
   welcome1 bienvenido bienvenida changeme cambiame cambiame123 cambiar temporal temporal123 provisional provisional123 default
   system system123 sistema sistema123 sael sael123 sz-sael szsael szsael123 gruposz grupo123 estudio estudio123 contable contable123
   contabilidad contabilidad123 contador contador123 asistente asistente123 empresa empresa123 oficina oficina123 sunat sunat123
   peru peru123 peru2024 peru2025 peru2026 lima lima123 lima2024 lima2025 lima2026 cusco arequipa trujillo piura chiclayo iloveyou
   teamo tequiero te-quiero amor amor123 amorcito princesa princess dragon dragones master master123 monkey shadow sunshine football
   futbol futbol123 barcelona realmadrid alianza alianzalima cristal universitario boca river messi messi10 ronaldo cristiano
   superman batman spiderman pokemon naruto abcabc aaaaaa aaaaaaaa abab1234 qazwsx qazwsxedc 1qaz2wsx zaq12wsx 1qazxsw2 mariposa
   pass pass123 passw0rd1 pa55word pa55w0rd p@ssword p@ssw0rd p@ssword1 p@ssw0rd1 trustno1 starwars hello hello123 hola hola123
   holamundo holamundo123 dios dios123 jesus jesus123 familia familia123 flores perro gato casa casa123 numero1 number1 internet
   computadora computadora123 computer computer1 laptop windows windows10 windows11 office office365 google google123 facebook
   enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre verano invierno primavera otono
   lunes martes miercoles jueves viernes sabado domingo soleado estrella estrellita corazon angelito angel tigre leon lobo
   sebastian alejandro daniel gabriel nicolas santiago valentina camila sofia lucia mateo andrea carlos carlitos luis luisa
   jose maria juan pedro miguel manuel rosa rosita carmen cesar cesar123 jorge javier ricardo fernando roberto victor
   peruano peruana iloveperu vivaelperu vivaperu machupicchu inkakola incakola cevichito pisco anticucho lomosaltado
   perucontable tributario tributaria tributos impuestos impuesto igv igv123 renta renta123 ruc ruc123 dni dni123 planilla
   planilla123 factura factura123 boleta boleta123 balance balance123 caja caja123 banco banco123 bcp bbva interbank scotiabank
   mypassword mypassword1 myp4ssword yourpassword newpassword newpass admin2024 admin2025 admin2026 admin2027 administrador1
   superadmin superuser supervisor gerente gerencia gerente123 jefe jefe123 secretaria secretaria123 trabajo trabajo123
   iloveyou1 iloveyou2 ilovemyself lovelove lovers sweetie sweety babygirl baby123 jordan23 michael jessica jennifer ashley
   hunter hunter2 whatever freedom nothing blink182 matrix cheese coffee orange purple summer winter spring autumn flower
   happy happy123 lucky lucky123 killer ninja ninja123 soccer hockey baseball basketball mustang ferrari porsche mercedes toyota
   yankees cowboys eagles 1234qwer qwer1234 asdf1234 asdfasdf qweasd qweasdzxc qweasdzxc123 zxcasdqwe 1234abcd a1b2c3 a1b2c3d4
   123abc 12345a 1234a 12345q 12345qwert 147258 147258369 159753 159357 741852 963852 789456 789456123 456789 456123 123654 321654
   1234qwer1 q1w2e3 q1w2e3r4t5 qweqwe qweqweqwe 123456a 123456q 123456789a 123456789q 1234567a 12345678a 12345678q 00000000
   11111111 22222222 33333333 55555555 77777777 88888888 99999999 1111111111 12341234 11223344 12121212 13131313 14141414
   10203040 102030 1020304050 01234567 0123456 1234512345 123456123456 123456654321`
    .split(/\s+/)
    .filter(Boolean),
);

const SECUENCIAS = ["0123456789", "abcdefghijklmnopqrstuvwxyz", "qwertyuiopasdfghjklzxcvbnm", "qazwsxedcrfvtgbyhnujmikolp"];

const sinTildes = (texto) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const invertir = (texto) => [...texto].reverse().join("");

// "Contrasena2026!" -> ["contrasena2026!", "contrasena"]
function variantes(password) {
  const base = sinTildes(password.trim().toLowerCase());
  const sinFinal = base.replace(/[^a-z]+$/, "");
  return sinFinal.length >= 4 && sinFinal !== base ? [base, sinFinal] : [base];
}

// true si la clave es una de las conocidas (o una de ellas con numeros o simbolos al final).
function esClaveComun(password) {
  return variantes(password).some((v) => COMUNES.has(v));
}

// true si es demasiado simple: casi un solo caracter repetido, o un tramo seguido del teclado o del alfabeto/numeros (en cualquier sentido).
function esClaveSimple(password) {
  const p = sinTildes(password.toLowerCase());
  if (new Set(p).size < 4) return true;
  return SECUENCIAS.some((s) => s.includes(p) || invertir(s).includes(p));
}

module.exports = { esClaveComun, esClaveSimple };
