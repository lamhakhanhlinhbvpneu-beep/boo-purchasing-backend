// Chạy API trên máy: npm run dev  ->  http://localhost:4000/api/health
const app = require("./app");
const port = process.env.PORT || 4000;
app.listen(port, () => console.log(`API đang chạy tại http://localhost:${port}/api`));
