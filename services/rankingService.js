const pool = require('../config/database');
const logger = require('../utils/logger');

class RankingService {
  
  constructor() {
    this.dqPaceThreshold = 150;
    this.batchSize = parseInt(process.env.BATCH_SIZE) || 1000;
    
    this.cotConfig = {
      '5K': { cutoffSeconds: 3600, cutoffText: '01:00:00' },
      '5KM': { cutoffSeconds: 3600, cutoffText: '01:00:00' },
      '10K': { cutoffSeconds: 7200, cutoffText: '02:00:00' },
      '10KM': { cutoffSeconds: 7200, cutoffText: '02:00:00' },
      '21K': { cutoffSeconds: 12600, cutoffText: '03:30:00' },
      'HALF': { cutoffSeconds: 12600, cutoffText: '03:30:00' },
      'HALF MARATHON': { cutoffSeconds: 12600, cutoffText: '03:30:00' },
      'HALFMARATHON': { cutoffSeconds: 12600, cutoffText: '03:30:00' },
      'MARATHON': { cutoffSeconds: 26100, cutoffText: '07:20:00' },
      '42K': { cutoffSeconds: 26100, cutoffText: '07:20:00' },
      '42.195': { cutoffSeconds: 26100, cutoffText: '07:20:00' },
      'FULL MARATHON': { cutoffSeconds: 26100, cutoffText: '07:20:00' },
      'FULLMARATHON': { cutoffSeconds: 26100, cutoffText: '07:20:00' },
      'DEFAULT': { cutoffSeconds: 9000, cutoffText: '02:30:00' }
    };
  }
  
  // =============================================
  // HELPERS
  // =============================================
  
  timeToSeconds(time) {
    if (!time || time === '00:00:00' || time === '00:00') return false;
    time = time.trim();
    let m = time.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
    if (m) return parseInt(m[1])*3600 + parseInt(m[2])*60 + parseInt(m[3]);
    m = time.match(/^(\d{1,2}):(\d{2})$/);
    if (m) return parseInt(m[1])*60 + parseInt(m[2]);
    return false;
  }
  
  secondsToTime(s) {
    if (s <= 0) return '00:00:00';
    return `${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor((s%3600)/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
  }
  
  hasCP(row) {
    for (let i = 1; i <= 5; i++) if (row[`cp${i}`] && row[`cp${i}`].trim()) return true;
    return false;
  }
  
  countCP(row) {
    let c = 0;
    for (let i = 1; i <= 5; i++) if (row[`cp${i}`] && row[`cp${i}`].trim()) c++;
    return c;
  }
  
  normalizeKey(v) {
    if (!v) return 'UNKNOWN';
    return v.toString().toUpperCase().replace(/\s+/g,' ').replace(/[^A-Z0-9\s\-]/g,'').trim() || 'UNKNOWN';
  }
  
  extractDistanceKm(row, fallback = 0) {
    if (row.distance_km) { let n = parseFloat(String(row.distance_km).replace(/[^0-9.]/g,'')); if (n>0&&n<=100) return n; }
    if (row.distance) {
      let v = row.distance.toString().toUpperCase().trim();
      let km = v.match(/^(\d+(?:\.\d+)?)\s*K/);
      if (km) { let n = parseFloat(km[1]); if (n>0&&n<=100) return n; }
      if (v.includes('HALF MARATHON')||v.includes('HM')) return 21.1;
      if (v.includes('FULL MARATHON')||v.includes('FM')||v.includes('MARATHON')) return 42.195;
      let n = parseFloat(v.replace(/[^0-9.]/g,''));
      if (n>0&&n<=100) return n;
    }
    let fb = parseFloat(fallback);
    return (fb>0&&fb<=100) ? fb : 0;
  }
  
  extractDistanceLabel(v) {
    if (!v) return 'Unknown';
    let val = v.toString().toUpperCase().trim();
    let km = val.match(/^(\d+(?:\.\d+)?)\s*K/);
    if (km) return km[1]+'K';
    if (val.includes('HALF MARATHON')||val.includes('HM')) return 'Half Marathon';
    if (val.includes('FULL MARATHON')||val.includes('FM')) return 'Full Marathon';
    let n = parseFloat(val.replace(/[^0-9.]/g,''));
    if (n>0) return n+'K';
    return val||'Unknown';
  }
  
  getCotConfig(label) {
    let key = this.normalizeKey(label);
    if (this.cotConfig[key]) return this.cotConfig[key];
    for (let [p,c] of Object.entries(this.cotConfig)) if (key.includes(this.normalizeKey(p))) return c;
    return this.cotConfig['DEFAULT'];
  }
  
  checkCOT(row, fallback = 0) {
    let gt = (row.gun_time||'').trim(), ft = (row.finish_time||'').trim();
    let ts = false;
    if (gt) ts = this.timeToSeconds(gt);
    if (ts===false && ft) ts = this.timeToSeconds(ft);
    if (ts===false) return { isCot: false };
    let dl = this.extractDistanceLabel(row.distance);
    let cfg = this.getCotConfig(dl);
    return { isCot: ts>=cfg.cutoffSeconds, timeText: this.secondsToTime(ts), cotText: cfg.cutoffText };
  }
  
  // =============================================
  // DETERMINE STATUS
  // =============================================
  determineStatus(row, eventDist = 0) {
    let gt = (row.gun_time||'').trim(), gs = (row.gun_start||'').trim(), ft = (row.finish_time||'').trim();
    let hcp = this.hasCP(row), cc = this.countCP(row);
    let vgt = this.timeToSeconds(gt)!==false, vft = this.timeToSeconds(ft)!==false;
    let vgs = gs && new Date(gs).getTime()>0;
    let hf = vgt || vft;
    
    // DQ Check
    if (vgs && hf && !hcp) {
      let st = new Date(gs).getTime()/1000;
      let fs = vgt ? this.timeToSeconds(gt) : this.timeToSeconds(ft);
      let total = fs<st ? fs : fs-st;
      if (total>0) {
        let dkm = this.extractDistanceKm(row, eventDist);
        if (dkm>0) {
          if ((total/dkm) < this.dqPaceThreshold) return { status: 'DQ' };
        } else if ((total/60)<30) {
          return { status: 'DQ' };
        }
      }
    }
    
    // COT Check
    let cot = this.checkCOT(row, eventDist);
    if (cot.isCot && hf) return { status: 'Cut of Time' };
    
    // Finished
    if (hf) return { status: 'Finished' };
    
    // DNF
    if (hcp) return { status: 'DNF' };
    
    // DNS
    return { status: 'DNS' };
  }
  
  // =============================================
  // PREPARE DATA
  // =============================================
  async prepareData(tableName, eventDist = 0) {
    let conn = await pool.getConnection();
    try {
      logger.info(`[Prepare] ${tableName}`);
      let t = Date.now();
      
      await conn.query(`UPDATE \`${tableName}\` SET gun_time = CONCAT('00:', gun_time) WHERE gun_time IS NOT NULL AND gun_time != '' AND gun_time REGEXP '^[0-9]{1,2}:[0-9]{2}$'`);
      await conn.query(`UPDATE \`${tableName}\` SET gun_time = NULL WHERE gun_time IN ('', '00:00:00', '0:00:00', '00:00')`);
      await conn.query(`UPDATE \`${tableName}\` SET status = NULL, rank_distance = NULL, rank_category = NULL, rank_cat_gender = NULL`);
      
      let [rows] = await conn.query(`SELECT * FROM \`${tableName}\``);
      logger.info(`  ${rows.length} rows`);
      
      let stats = { Finished: 0, 'Cut of Time': 0, DNF: 0, DNS: 0, DQ: 0 };
      let cases = [], bibs = [];
      
      for (let r of rows) {
        let s = this.determineStatus(r, eventDist);
        cases.push(`WHEN bib = ${conn.escape(r.bib)} THEN ${conn.escape(s.status)}`);
        bibs.push(conn.escape(r.bib));
        stats[s.status]++;
        
        if (cases.length >= this.batchSize) {
          await conn.query(`UPDATE \`${tableName}\` SET status = CASE ${cases.join(' ')} END WHERE bib IN (${bibs.join(',')})`);
          cases = []; bibs = [];
        }
      }
      
      if (cases.length > 0) {
        await conn.query(`UPDATE \`${tableName}\` SET status = CASE ${cases.join(' ')} END WHERE bib IN (${bibs.join(',')})`);
      }
      
      let el = ((Date.now()-t)/1000).toFixed(2);
      logger.info(`  ✅ ${el}s | F:${stats.Finished} COT:${stats['Cut of Time']} DNF:${stats.DNF} DNS:${stats.DNS} DQ:${stats.DQ}`);
      
      return { success: true, finished: stats.Finished, cot: stats['Cut of Time'], dnf: stats.DNF, dns: stats.DNS, dq: stats.DQ, total: rows.length, elapsed: parseFloat(el) };
    } finally { conn.release(); }
  }
  
  // =============================================
  // CALCULATE RANKING
  // =============================================
  async calculateRanking(tableName, rankType) {
    let conn = await pool.getConnection();
    try {
      logger.info(`[Ranking] ${rankType}`);
      let t = Date.now();
      
      let order = {
        rank_distance: 'distance, gun_time, bib',
        rank_category: 'distance, category, gun_time, bib',
        rank_cat_gender: 'distance, gender, gun_time, bib'
      };
      
      let [rows] = await conn.query(`SELECT bib, distance, category, gender FROM \`${tableName}\` WHERE status = 'Finished' AND gun_time IS NOT NULL AND gun_time != '' ORDER BY ${order[rankType]}`);
      
      let grp = '', rnk = 0, cases = [], bibs = [];
      
      for (let r of rows) {
        let g;
        if (rankType==='rank_distance') g = r.distance||'Unknown';
        else if (rankType==='rank_category') g = (r.distance||'Unknown')+'|'+(r.category||'Unknown');
        else g = (r.distance||'Unknown')+'|'+(r.gender||'Unknown');
        
        if (grp!==g) { grp=g; rnk=1; }
        cases.push(`WHEN bib = ${conn.escape(r.bib)} THEN ${rnk}`);
        bibs.push(conn.escape(r.bib));
        rnk++;
        
        if (cases.length >= this.batchSize) {
          await conn.query(`UPDATE \`${tableName}\` SET ${rankType} = CASE ${cases.join(' ')} END WHERE bib IN (${bibs.join(',')})`);
          cases = []; bibs = [];
        }
      }
      
      if (cases.length > 0) {
        await conn.query(`UPDATE \`${tableName}\` SET ${rankType} = CASE ${cases.join(' ')} END WHERE bib IN (${bibs.join(',')})`);
      }
      
      let el = ((Date.now()-t)/1000).toFixed(2);
      logger.info(`  ✅ ${rows.length} rows in ${el}s`);
      return { success: true, rankType, affectedRows: rows.length, elapsed: parseFloat(el) };
    } finally { conn.release(); }
  }
  
  // =============================================
  // VERIFY
  // =============================================
  async verifyRanking(tableName) {
    let conn = await pool.getConnection();
    try {
      let [u] = await conn.query(`SELECT COUNT(*) c FROM \`${tableName}\` WHERE status='Finished' AND rank_distance IS NULL`);
      let [b] = await conn.query(`SELECT COUNT(*) c FROM \`${tableName}\` WHERE status IN ('DQ','Cut of Time','DNS','DNF') AND rank_distance IS NOT NULL`);
      if (b[0].c>0) {
        await conn.query(`UPDATE \`${tableName}\` SET rank_distance=NULL, rank_category=NULL, rank_cat_gender=NULL WHERE status IN ('DQ','Cut of Time','DNS','DNF')`);
      }
      return { unranked: u[0].c, fixed: b[0].c };
    } finally { conn.release(); }
  }
  
  // =============================================
  // FULL PROCESS
  // =============================================
  async fullProcess(tableName, eventId, eventDist = 0) {
    let t = Date.now();
    logger.info(`\n${'='.repeat(40)}\n🚀 ${tableName}\n${'='.repeat(40)}`);
    
    let prep = await this.prepareData(tableName, eventDist);
    
    let ranks = {};
    for (let type of ['rank_distance', 'rank_category', 'rank_cat_gender']) {
      ranks[type] = await this.calculateRanking(tableName, type);
    }
    
    await this.verifyRanking(tableName);
    
    let el = ((Date.now()-t)/1000).toFixed(2);
    logger.info(`✅ ${el}s | F:${prep.finished} COT:${prep.cot} DNF:${prep.dnf} DNS:${prep.dns} DQ:${prep.dq}\n`);
    
    return { success: true, totalElapsed: parseFloat(el), prepare: prep, rankings: ranks };
  }
  
  // =============================================
  // GET STATS
  // =============================================
  async getStats(tableName) {
    let conn = await pool.getConnection();
    try {
      let [r] = await conn.query(`
        SELECT COUNT(*) total,
          SUM(status='Finished') finished,
          SUM(status='Cut of Time') cot,
          SUM(status='DNS') dns,
          SUM(status='DNF') dnf,
          SUM(status='DQ') dq,
          SUM(rank_distance IS NOT NULL) ranked
        FROM \`${tableName}\`
      `);
      return r[0];
    } finally { conn.release(); }
  }
}

module.exports = new RankingService();