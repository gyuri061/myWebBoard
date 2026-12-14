//express 모듈 불러오기
const express = require('express');
const alertAndGo = require('../alert');

//라우터 생성
const router = express.Router();

//라우팅 설정
router.route('/reg')
.get((req, res) => {
    res.render('register');
})
.post(async(req, res) => {
    //post data 열기
    const {userid, passwd, name, email} = req.body;
    if (!userid || !passwd || !name || !email) {   //값이 하나라도 빠진게 있으면 참
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    //mysql 모듈 불러오기
    const dbConn = require('../db/dbconnect');   //상대경로(같은 경로에 있지 않으므로 ../로 상위폴더로 이동 후 db폴더 안에 있는 dbconnect.js를 불러옴)
    //아이디 중복 체크
    try {  //예외처리
        let sql = `SELECT * FROM User WHERE userid =  '${userid}'`;    //쿼리 감싸는 건 따옴표 아니고 백틱 (`)
        let [rows] = await dbConn.query(sql);
        if ( rows.length > 0) {   //중복된 아이디가 있으면
            console.error('중복 아이디')
            return res.render('register', {error:true, msg:'이미 사용 중인 아이디 입니다.'});   //중복된 아이디가 있으면 입력했던 값들을 다시 보여
     }
    } catch (err) {
        console.error('쿼리 실행 오류:', err);
        return alertAndGo(res,'쿼리 실행 오류')
    }
    //사용자 추가
    try { 
        let sql = `INSERT INTO User VALUES ('${userid}', PASSWORD('${passwd}'), '${name}', '${email}', now())`;
        let [results] = await dbConn.query(sql);
        console.log('사용자 등록 성공:', results);
        req.session.userid = userid;   // 가입하면 바로 로그인
        req.session.loginTime = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
        return res.render('register_res', {error:false, name: name});
    }
    catch (err) {
        console.error('사용자 추가 오류:', err);
        return alertAndGo(res,'사용자 추가 오류');
    }
});

//로그인
router.route('/login')
.get((req, res) => {
    res.render('login');
})
.post(async(req, res) => {
    //post data 열기
    const {userid, passwd} = req.body;
    if (!userid || !passwd) {   
        return res.status(400).send('필수값이 입력되지 않았습니다.');
    }
    //mysql 모듈 불러오기
    const dbConn = require('../db/dbconnect');   //상대경로(같은 경로에 있지 않으므로 ../로 상위폴더로 이동 후 db폴더 안에 있는 dbconnect.js를 불러옴)
    //사용자 확인
    try {  
        let sql = `SELECT * FROM User WHERE userid ='${userid}' and password = PASSWORD('${passwd}')`;   //pw 암호문 처리
        let [rows] = await dbConn.query(sql);
        if ( rows.length == 0) {   //중복된 아이디가 있으면
            console.error('로그인 오류')
            return res.render('login_res', {error:true, msg:'아이디 또는 암호가 일치하지 않습니다.'});   //중복된 아이디가 있으면 입력했던 값들을 다시 보여
     }
    console.log('사용자 로그인:', userid);
    let name = rows[0].name;
    //세션에 인증 정보 저장
    req.session.userid = rows[0].userid;
    req.session.loginTime = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' });
    return res.render('login_res', {error:false, name: name});
    } catch (err) {
        console.error('쿼리 실행 오류:', err);
        return alertAndGo(res,'쿼리 실행 오류')
    }

});

//로그아웃
router.route('/logout')
.get((req, res) => {
    req.session.destroy((err) => {
        if (err) {
            console.error('로그아웃 오류: ', err)
            return alertAndGo (res,'로그아웃 오류');
        }
        res.clearCookie('connect.sid');
        return alertAndGo(res, '로그아웃 되었습니다.', '/User/login');
    });
});

function requireLogin(req, res, next) {
    if (!req.session.userid) return res.redirect('/User/login');
    next();
}

//마이페이지
router.route('/mypage')
.get(requireLogin, async (req, res) => {
    const dbConn = require('../db/dbconnect');
    const userid = req.session.userid;
    const pageCount = 5;

    const getQueries = () => ({
        posts: {
            count: `SELECT COUNT(*) AS cnt FROM Board WHERE userid = '${userid}'`,
            list: `SELECT idx, title, reg_date, hit FROM Board
                   WHERE userid = '${userid}' ORDER BY idx DESC LIMIT ${page * pageCount}, ${pageCount}`
        },
        comments: {
            count: `SELECT COUNT(*) AS cnt FROM BoardComment c
                    JOIN Board b ON c.board_idx = b.idx WHERE c.userid = '${userid}'`,
            list: `SELECT b.idx, IF(b.board_type = 'secret', '익명', b.userid) AS userid, b.title, c.content
                   FROM BoardComment c
                   JOIN Board b ON c.board_idx = b.idx
                   WHERE c.userid = '${userid}' ORDER BY c.idx DESC LIMIT ${page * pageCount}, ${pageCount}`
        },
        likes: {
            count: `SELECT COUNT(*) AS cnt FROM BoardLike l
                    JOIN Board b ON l.board_idx = b.idx WHERE l.userid = '${userid}'`,
            list: `SELECT b.idx, IF(b.board_type = 'secret', '익명', b.userid) AS userid, b.title
                   FROM BoardLike l
                   JOIN Board b ON l.board_idx = b.idx
                   WHERE l.userid = '${userid}' ORDER BY b.idx DESC LIMIT ${page * pageCount}, ${pageCount}`
        }
    });


    //선택한 메뉴 (없으면 메뉴만 표시)
    const tab = ['posts', 'comments', 'likes'].includes(req.query.tab) ? req.query.tab : '';
    let page = parseInt(req.query.page) || 0;

    try {
        const [users] = await dbConn.query(
            `SELECT userid, name, email FROM User WHERE userid = '${userid}'`);

        let list = [];
        let totalCount = 0;
        let totalPage = 0;

        if (tab) {
            const [results] = await dbConn.query(getQueries()[tab].count);
            totalCount = Number(results[0].cnt);
            totalPage = Math.ceil(totalCount / pageCount);
            if (page >= totalPage) page = totalPage - 1;
            if (page < 0) page = 0;

            [list] = await dbConn.query(getQueries()[tab].list);
        }

        return res.render('mypage', {
            user: users[0],
            tab, list, page, totalPage, totalCount,
            loginTime: req.session.loginTime
        });
    } catch (err) {
        console.error('마이페이지 오류:', err);
        return alertAndGo(res,'마이페이지 오류');
    }
});

//회원 정보 수정 화면
router.route('/mypage/edit')
.get(requireLogin, async (req, res) => {
    const dbConn = require('../db/dbconnect');
    const messages = {
        name: '이름이 변경되었습니다.',
        email: '이메일이 변경되었습니다.',
        password: '암호가 변경되었습니다.',
        wrong: '현재 암호가 일치하지 않습니다.',
        same_name: '현재 이름과 같습니다. 다른 이름을 입력해 주세요.',
        same_email: '현재 이메일과 같습니다. 다른 이메일을 입력해 주세요.',
        same_password: '현재 암호와 같은 암호로는 변경할 수 없습니다.'
    };
    try {
        const [users] = await dbConn.query(
            `SELECT name, email FROM User WHERE userid = '${req.session.userid}'`);
        return res.render('mypage_edit', {
            user: users[0],
            msg: messages[req.query.result] || ''
        });
    } catch (err) {
        console.error('회원 정보 조회 오류:', err);
        return alertAndGo(res,'회원 정보 조회 오류');
    }
});

//다른 사용자 프로필
router.route('/profile/:userid')
.get(requireLogin, async (req, res) => {
    const dbConn = require('../db/dbconnect');
    const targetId = req.params.userid;
    //내 아이디면 마이페이지로
    if (targetId === req.session.userid) {
        return res.redirect('/User/mypage');
    }
    const pageCount = 5; //페이지 당 글의 수
    let page = parseInt(req.query.page) || 0;
    const from = parseInt(req.query.from) || 0; //돌아갈 글 번호
    const bp = parseInt(req.query.bp) || 0;     //그 글을 보던 목록 페이지
    try {
        const [users] = await dbConn.query(
            `SELECT userid, name, email FROM User WHERE userid = '${targetId}'`);
        if (users.length === 0) return res.status(404).send('존재하지 않는 회원입니다.');

        //상대가 쓴 글의 수 (비밀게시판 글 제외)
        const [results] = await dbConn.query(
            `SELECT COUNT(*) AS cnt FROM Board WHERE userid = '${targetId}' AND board_type <> 'secret'`);
        const totalCount = Number(results[0].cnt);
        const totalPage = Math.ceil(totalCount / pageCount);
        if (page >= totalPage) page = totalPage - 1;
        if (page < 0) page = 0;

        //현재 페이지의 글 (비밀게시판 글 제외)
        const [posts] = await dbConn.query(
           `SELECT idx, title, reg_date, hit FROM Board
             WHERE userid = '${targetId}' AND board_type <> 'secret' 
             ORDER BY idx DESC LIMIT ${page * pageCount}, ${pageCount}`);

        return res.render('profile', {
            user: users[0],
            loginUser: req.session.userid,
            posts, page, totalPage, totalCount,
            from, bp
        });
    } catch (err) {
        console.error('프로필 조회 오류:', err);
        return alertAndGo(res,'프로필 조회 오류');
    }
});

//이름 변경
router.route('/mypage/edit/name')
.post(requireLogin, async (req, res) => {
    const userid = req.session.userid;
    const name = (req.body.name || '').trim();
    if (!name) return res.status(400).send('이름을 입력해 주세요.');
    const dbConn = require('../db/dbconnect');
    try {
        //저장된 이름과 같으면 변경하지 않음
        const [users] = await dbConn.query('SELECT name FROM User WHERE userid = ?', [userid]);
        if (users[0].name === name) {
            return res.redirect('/User/mypage/edit?result=same_name');
        }
        await dbConn.query(`UPDATE User SET name = '${name}' WHERE userid = '${req.session.userid}'`);
        return res.redirect('/User/mypage/edit?result=name');
    } catch (err) {
        console.error('이름 변경 오류:', err);
        return alertAndGo(res,'이름 변경 오류');
    }
});

//이메일 변경
router.route('/mypage/edit/email')
.post(requireLogin, async (req, res) => {
    const userid = req.session.userid;
    const email = (req.body.email || '').trim();
    if (!email) return res.status(400).send('이메일을 입력해 주세요.');
    const dbConn = require('../db/dbconnect');
    try {
        //저장된 이메일과 같으면 변경하지 않음 (대소문자는 구분하지 않음)
        const [users] = await dbConn.query('SELECT email FROM User WHERE userid = ?', [userid]);
        if (users[0].email.toLowerCase() === email.toLowerCase()) {
            return res.redirect('/User/mypage/edit?result=same_email');
        }
        await dbConn.query(`UPDATE User SET email = '${email}' WHERE userid = '${req.session.userid}'`);
        return res.redirect('/User/mypage/edit?result=email');
    } catch (err) {
        console.error('이메일 변경 오류:', err);
        return alertAndGo(res,'이메일 변경 오류');
    }
});

//암호 변경
router.route('/mypage/edit/password')
.post(requireLogin, async (req, res) => {
    const { passwd, newPasswd } = req.body;
    if (!passwd || !newPasswd) return res.status(400).send('필수값이 입력되지 않았습니다.');
    //현재 암호와 같은 암호로는 변경 불가
    if (passwd === newPasswd) {
        return res.redirect('/User/mypage/edit?result=same_password');
    }
    const dbConn = require('../db/dbconnect');
    try {
        //현재 암호가 맞을 때만 변경됨
        const [result] = await dbConn.query(
            `UPDATE User SET password = PASSWORD('${newPasswd}') 
            WHERE userid = '${req.session.userid}' AND password = PASSWORD('${passwd}')`);
        const status = result.affectedRows === 0 ? 'wrong' : 'password';
        return res.redirect('/User/mypage/edit?result=' + status);
    } catch (err) {
        console.error('암호 변경 오류:', err);
        return alertAndGo(res, '암호 변경 오류');
    }
});
module.exports = router;