import { Request } from '../core/http.js';

export class Endpoint{
    async currentUser(){
        return await new Request("/api/general/permissions/current/read").Exec_();
    }
}