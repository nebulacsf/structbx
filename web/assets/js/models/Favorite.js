import { Request } from '../core/http.js';

export class Favorite{
    async read(){
        return await new Request("/api/general/favorites/read").Exec_();
    }
    async add(kind, target){
        const data = new FormData();
        data.append('kind', kind);
        data.append('target', target);

        return await new Request("/api/general/favorites/add", "POST", data, false).Exec_();
    }
    async remove(kind, target){
        // Query parameters, like every other delete endpoint of the API.
        return await new Request(`/api/general/favorites/delete?kind=${kind}&target=${target}`, "DEL").Exec_();
    }
}
