# Grav_realist_v4_cette_fois_c-est_la_bonne_s-il_vous_plait

/*
 * UNIVERSAL GRAVITY
 * Mod pour Sandboxels
 *
 * - Supprime la gravité verticale normale.
 * - Tous les pixels s'attirent entre eux.
 * - Les objets normalement immobiles peuvent être déplacés.
 * - Les objets lourds attirent davantage les objets légers.
 * - La force diminue avec la distance.
 *
 * Compatible avec Sandboxels récent.
 */

// ============================================================
// CONFIGURATION
// ============================================================

// Force générale de la gravité.
// Augmente cette valeur pour une gravité plus forte.
const UG_GRAVITY = 0.055;

// Distance maximale à laquelle deux objets peuvent s'attirer.
const UG_RANGE = 35;

// Nombre maximum de pixels pris en compte autour d'un objet.
// Limite le lag sur les grandes scènes.
const UG_MAX_NEIGHBORS = 80;

// Vitesse maximale d'un pixel.
const UG_MAX_SPEED = 3.5;

// Friction très légère pour éviter que tout parte à une vitesse
// infinie.
const UG_FRICTION = 0.985;

// Masse minimale.
const UG_MIN_MASS = 0.1;

// Masse maximale utilisée par le calcul.
const UG_MAX_MASS = 100;

// Combien de ticks entre deux calculs de gravité.
// 1 = maximum de précision.
// 2 = beaucoup moins lourd.
const UG_TICK_RATE = 1;


// ============================================================
// SAUVEGARDE DES COMPORTEMENTS
// ============================================================

const universalGravityOriginalBehaviors = {};

for (let elementName in elements) {
    if (!elements[elementName]) continue;

    universalGravityOriginalBehaviors[elementName] =
        elements[elementName].behavior;
}


// ============================================================
// SUPPRESSION DE LA GRAVITÉ NORMALE
// ============================================================
//
// On remplace les comportements normaux afin que Sand, Water,
// Rock, etc. ne tombent plus simplement vers le bas.
//
// La nouvelle gravité est calculée entièrement par le mod.
//
// ============================================================

for (let elementName in elements) {
    if (!elements[elementName]) continue;

    // On ne modifie pas les éléments spéciaux sans pixel physique.
    if (elements[elementName].hidden === true) continue;

    elements[elementName].behavior = [
        "XX",
        "XX",
        "XX"
    ];
}


// ============================================================
// CALCUL DE LA MASSE
// ============================================================

function ugGetMass(pixel) {

    if (!pixel || !elements[pixel.element]) {
        return UG_MIN_MASS;
    }

    let element = elements[pixel.element];

    let mass = element.density;

    // Certains éléments n'ont pas de densité exploitable.
    if (typeof mass !== "number" || !isFinite(mass)) {
        mass = 1;
    }

    // Les densités négatives ou nulles deviennent une petite masse.
    mass = Math.abs(mass);

    if (mass < UG_MIN_MASS) {
        mass = UG_MIN_MASS;
    }

    if (mass > UG_MAX_MASS) {
        mass = UG_MAX_MASS;
    }

    return mass;
}


// ============================================================
// RÉCUPÉRATION DES PIXELS
// ============================================================

function ugGetPixels() {

    let result = [];

    if (!pixelMap) {
        return result;
    }

    for (let x = 0; x < pixelMap.length; x++) {

        if (!pixelMap[x]) continue;

        for (let y = 0; y < pixelMap[x].length; y++) {

            let pixel = pixelMap[x][y];

            if (!pixel) continue;

            // Ignore les pixels invalides.
            if (!pixel.element) continue;

            result.push(pixel);
        }
    }

    return result;
}


// ============================================================
// DÉPLACEMENT PHYSIQUE
// ============================================================

function ugMovePixel(pixel, dx, dy) {

    if (!pixel) return;

    let oldX = pixel.x;
    let oldY = pixel.y;

    let newX = Math.round(oldX + dx);
    let newY = Math.round(oldY + dy);

    // Pas de mouvement.
    if (newX === oldX && newY === oldY) {
        return;
    }

    // Vérification des limites.
    if (
        newX < 0 ||
        newY < 0 ||
        newX >= width ||
        newY >= height
    ) {
        return;
    }

    let target = getPixel(newX, newY);

    // Case vide : déplacement direct.
    if (!target) {

        pixelMap[oldX][oldY] = null;

        pixel.x = newX;
        pixel.y = newY;

        pixelMap[newX][newY] = pixel;

        return;
    }

    // ========================================================
    // COLLISION
    // ========================================================

    let targetMass = ugGetMass(target);
    let pixelMass = ugGetMass(pixel);

    // Si l'objet déplacé est plus lourd, il peut pousser
    // l'objet plus léger.
    if (pixelMass > targetMass * 1.25) {

        let pushX = newX + Math.sign(dx);
        let pushY = newY + Math.sign(dy);

        if (
            pushX >= 0 &&
            pushY >= 0 &&
            pushX < width &&
            pushY < height
        ) {

            let pushTarget = getPixel(pushX, pushY);

            if (!pushTarget) {

                pixelMap[pushX][pushY] = target;

                target.x = pushX;
                target.y = pushY;

                pixelMap[newX][newY] = pixel;

                pixelMap[oldX][oldY] = null;

                pixel.x = newX;
                pixel.y = newY;

                return;
            }
        }
    }

    // Sinon, on ne traverse pas l'objet.
}


// ============================================================
// GRAVITÉ
// ============================================================

let universalGravityTick = 0;

runEveryTick(function () {

    universalGravityTick++;

    if (universalGravityTick % UG_TICK_RATE !== 0) {
        return;
    }

    let pixels = ugGetPixels();

    if (pixels.length <= 1) {
        return;
    }

    // ========================================================
    // VITESSES
    // ========================================================

    // On stocke les accélérations séparément afin que les
    // déplacements ne changent pas immédiatement le calcul.
    let accelerations = new Map();

    for (let i = 0; i < pixels.length; i++) {

        let p = pixels[i];

        accelerations.set(p, {
            x: 0,
            y: 0
        });
    }


    // ========================================================
    // ATTRACTION ENTRE TOUS LES OBJETS
    // ========================================================

    for (let i = 0; i < pixels.length; i++) {

        let p1 = pixels[i];

        if (!p1) continue;

        let acceleration = accelerations.get(p1);

        if (!acceleration) continue;


        // Recherche des objets proches.
        let neighbors = [];

        for (let j = 0; j < pixels.length; j++) {

            if (i === j) continue;

            let p2 = pixels[j];

            if (!p2) continue;

            let dx = p2.x - p1.x;
            let dy = p2.y - p1.y;

            let distanceSquared =
                dx * dx +
                dy * dy;

            if (distanceSquared <= 0) {
                continue;
            }

            let distance = Math.sqrt(distanceSquared);

            if (distance > UG_RANGE) {
                continue;
            }

            neighbors.push({
                pixel: p2,
                distance: distance,
                dx: dx,
                dy: dy
            });
        }


        // Trier les objets par distance.
        neighbors.sort(function (a, b) {
            return a.distance - b.distance;
        });


        // Limitation anti-lag.
        if (neighbors.length > UG_MAX_NEIGHBORS) {
            neighbors.length = UG_MAX_NEIGHBORS;
        }


        // ====================================================
        // CALCUL DE L'ATTRACTION
        // ====================================================

        let mass1 = ugGetMass(p1);

        for (let n = 0; n < neighbors.length; n++) {

            let info = neighbors[n];

            let p2 = info.pixel;

            let distance = info.distance;

            let mass2 = ugGetMass(p2);

            // Direction vers p2.
            let dirX = info.dx / distance;
            let dirY = info.dy / distance;


            // ------------------------------------------------
            // Gravité simplifiée :
            //
            // F = G * m1 * m2 / r²
            //
            // Puis on transforme la force en accélération.
            // ------------------------------------------------

            let force =
                UG_GRAVITY *
                mass1 *
                mass2 /
                Math.max(distance * distance, 1);


            let accelerationAmount =
                force / Math.max(mass1, 1);


            // Limite l'effet des objets extrêmement proches.
            accelerationAmount =
                Math.min(accelerationAmount, 0.75);


            acceleration.x +=
                dirX * accelerationAmount;

            acceleration.y +=
                dirY * accelerationAmount;
        }
    }


    // ========================================================
    // APPLICATION DU MOUVEMENT
    // ========================================================

    for (let i = 0; i < pixels.length; i++) {

        let pixel = pixels[i];

        if (!pixel) continue;

        // Le pixel peut avoir été supprimé entre temps.
        if (!pixelMap[pixel.x]) continue;

        if (pixelMap[pixel.x][pixel.y] !== pixel) {
            continue;
        }


        let acceleration =
            accelerations.get(pixel);

        if (!acceleration) continue;


        // ----------------------------------------------------
        // Sauvegarde d'une vitesse individuelle.
        // ----------------------------------------------------

        if (typeof pixel.ugVX !== "number") {
            pixel.ugVX = 0;
        }

        if (typeof pixel.ugVY !== "number") {
            pixel.ugVY = 0;
        }


        // Ajout de l'accélération.
        pixel.ugVX += acceleration.x;
        pixel.ugVY += acceleration.y;


        // Friction.
        pixel.ugVX *= UG_FRICTION;
        pixel.ugVY *= UG_FRICTION;


        // Limitation de vitesse.
        pixel.ugVX =
            Math.max(
                -UG_MAX_SPEED,
                Math.min(UG_MAX_SPEED, pixel.ugVX)
            );

        pixel.ugVY =
            Math.max(
                -UG_MAX_SPEED,
                Math.min(UG_MAX_SPEED, pixel.ugVY)
            );


        // ----------------------------------------------------
        // Déplacement.
        // ----------------------------------------------------

        let moveX = pixel.ugVX;
        let moveY = pixel.ugVY;


        // Pour éviter qu'un déplacement inférieur à 1 pixel
        // ne soit complètement perdu.
        if (Math.abs(moveX) >= 0.1 ||
            Math.abs(moveY) >= 0.1) {

            ugMovePixel(
                pixel,
                moveX,
                moveY
            );
        }
    }
});


// ============================================================
// NETTOYAGE DES VITESSES
// ============================================================
//
// Lorsque le canvas est réinitialisé, les pixels disparaissent.
// Cette fonction évite de conserver des références inutiles.
//
// ============================================================

if (typeof runAfterReset === "function") {

    runAfterReset(function () {

        // Rien à faire : les propriétés ugVX / ugVY sont
        // simplement supprimées avec les anciens pixels.

    });
}


// ============================================================
// MESSAGE CONSOLE
// ============================================================

console.log(
    "[Universal Gravity] Gravité mutuelle activée !"
);

console.log(
    "[Universal Gravity] Force : " +
    UG_GRAVITY
);

console.log(
    "[Universal Gravity] Portée : " +
    UG_RANGE
);
