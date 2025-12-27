const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const bodyParser = require('body-parser');

const app = express();
app.use(cors());
app.use(bodyParser.json());

// CONFIGURATION DE LA BASE DE DONNÉES
// (Coolify remplira ces infos tout seul grâce aux Variables)
const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'henhouse',
    port: process.env.DB_PORT || 3306
};

// CONNEXION ET CRÉATION AUTOMATIQUE DES TABLES
async function initDB() {
    try {
        const connection = await mysql.createConnection(dbConfig);
        console.log('✅ Connecté à la Base de Données !');

        // Table Utilisateurs (Employés)
        await connection.query(`
            CREATE TABLE IF NOT EXISTS users (
                id INT AUTO_INCREMENT PRIMARY KEY,
                discord_id VARCHAR(50) UNIQUE NOT NULL,
                username VARCHAR(50) NOT NULL,
                password_hash VARCHAR(255),
                role VARCHAR(20) DEFAULT 'Employé',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);

        // Table Ventes
        await connection.query(`
            CREATE TABLE IF NOT EXISTS sales (
                id INT AUTO_INCREMENT PRIMARY KEY,
                discord_id VARCHAR(50),
                amount DECIMAL(10, 2),
                status VARCHAR(20) DEFAULT 'PENDING',
                log_date TIMESTAMP,
                items_json TEXT
            )
        `);

        console.log('✅ Tables vérifiées/créées avec succès.');
        return connection;
    } catch (err) {
        console.error('❌ Erreur BDD:', err.message);
        process.exit(1);
    }
}

// --- ROUTES ---

// 1. Route de Login (Pour le futur site)
app.post('/api/login', async (req, res) => {
    const { username, password } = req.body;
    const db = await mysql.createConnection(dbConfig);
    
    const [users] = await db.execute('SELECT * FROM users WHERE username = ?', [username]);
    if (users.length === 0) return res.status(401).json({ error: "Utilisateur inconnu" });
    
    const user = users[0];
    if (!user.password_hash) return res.status(403).json({ error: "Compte non activé" });

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: "Mot de passe incorrect" });

    const token = jwt.sign({ id: user.id, role: user.role }, 'SECRET_KEY_TEMPORAIRE', { expiresIn: '24h' });
    res.json({ token, user: { name: user.username, role: user.role } });
    db.end();
});

// 2. Webhook FiveM (Réception automatique des données)
app.post('/webhook/fivem', async (req, res) => {
    const data = req.body;
    console.log("📩 Reçu de FiveM:", data);

    const db = await mysql.createConnection(dbConfig);

    // Exemple : Prise de service (Setjob)
    if (data.logType === 'setjob' && data.data) {
        await db.execute(
            `INSERT INTO users (discord_id, username) VALUES (?, ?) 
             ON DUPLICATE KEY UPDATE username = VALUES(username)`,
            [data.data.discord, data.data.properName]
        );
        console.log(`👤 Employé mis à jour : ${data.data.properName}`);
    }

    // Exemple : Vente (Banking)
    if (data.logType === 'banking_transfer' && data.data) {
        // Logique à affiner selon tes logs exacts
        await db.execute(
            `INSERT INTO sales (discord_id, amount, status, log_date) VALUES (?, ?, 'PENDING', NOW())`,
            [data.data.discord, data.data.amount]
        );
        console.log(`💰 Vente détectée : ${data.data.amount}$`);
    }

    res.json({ status: 'ok' });
    db.end();
});

app.get('/', (req, res) => res.send('Hen House API is Running 🐔'));

const PORT = 80;
app.listen(PORT, () => console.log(`🚀 Serveur démarré sur le port ${PORT}`));