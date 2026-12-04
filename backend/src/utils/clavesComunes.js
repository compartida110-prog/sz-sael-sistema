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
   enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre verano invierno primavera otono`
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
