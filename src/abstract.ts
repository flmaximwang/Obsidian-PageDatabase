import { App, Editor, MarkdownView, Modal, Notice, Plugin, PluginSettingTab, Setting } from 'obsidian';
import { getAPI, DataviewApi, DataArray, Literal } from 'obsidian-dataview';
const dfd = require("danfojs")
import { DataFrame, Series } from "danfojs"
import { ArrayType2D } from 'danfojs/dist/danfojs-base/shared/types';

let api = getAPI() as DataviewApi;
if (api === undefined) {
    throw new Error("Dataview API is not available");
}

export class PageDatabase {
    // 在 page 中使用 Markdown 列表与 dataview 创建数据库
    // 该脚本用于从这一 markdown 表格中生成数据表并进行分析
    // 生成的数据表是一个列表, 类似于 [{"property 1": value 1, "property 2": value 2, ...}, {"property 1": value 3, "property 2": value 4, ...}]
    // 也可用于对所有类似的数据表进行处理
    content: DataFrame;

    constructor(pages: DataArray<Record<string, Literal | Array<Literal>>>, keys: Array<string>) {

        if ("page" in keys) {
            throw new Error("page is a reserved property name, please use another name");
        }

        let database_list = [];

        for (let page of pages) {
            let pre_database_for_page = Object.fromEntries(
                keys.map(k => [k, []])
            ) as Record<string, Array<Literal>>;

            for (let key of keys) {
                if (page[key] === undefined || page[key] === null) {
                    pre_database_for_page[key] = [];
                }
                else if (!Array.isArray(page[key])) {
                    pre_database_for_page[key] = [page[key]];
                }
                else {
                    const items = page[key] as Array<Literal>;
                    pre_database_for_page[key] = [];
                    for (let item of items) {
                        if (item === null || item === undefined) {
                            pre_database_for_page[key].push("");
                        }
                        else if (typeof item === "string") {
                            pre_database_for_page[key].push(item);
                        }
                        else {
                            pre_database_for_page[key].push(JSON.stringify(item));
                        }
                    }
                }
            }
            
            let max_length = Math.max(...Object.values(pre_database_for_page).map(x => x.length));
            if (max_length === 0) {
                continue;
            }
            for (let key of keys) {
                if (pre_database_for_page[key].length < max_length) {
                    pre_database_for_page[key].push(...Array(max_length - pre_database_for_page[key].length).fill(""));
                }
            }
            // console.log(pre_database_for_page)
            
            // 将对象结构的 pre_database_for_page 转换 Dataframe, 并去除空行 (所有 key 都为 "" 的行)
            let database_for_page = new DataFrame(pre_database_for_page);
            // console.log(database_for_page)
            if (database_for_page.shape[0] === 0) {
                continue;
            }
            const non_empty_row_filter = database_for_page.apply(
                (row: Array<string>) => {
                    return !row.every(x => x === "");
                }
            )
            // console.log(non_empty_row_filter)
            database_for_page = database_for_page.query(non_empty_row_filter as Series);
            // console.log(database_for_page)
            if (database_for_page.shape[0] === 0) {
                continue;
            }
            database_for_page.addColumn('page', Array(database_for_page.shape[0]).fill(page), {inplace: true});
            // console.log(database_for_page);
            database_list.push(database_for_page);

        }
        
        if (database_list.length === 0) {
            this.content = new DataFrame([], {columns: keys.concat("page")});
        }
        else {
            this.content = dfd.concat({ dfList: database_list, axis: 0 });
        }

    }

    print() {
        this.content.print();
    }

    show(options: {headers?: string[], headers_to_show?: string[]} = {}) {

        // headers: 指定要显示的列名. table 可以显示整个数据表的一部分
        // headers_to_show: 指定要显示的列名. table 实际显示的header 和 column name 不同
        const { headers = [], headers_to_show = [] } = options;
        const valid_headers = headers.filter(x => this.content.columns.includes(x));

        let hheaders = headers.length === 0 ? this.content.columns.slice() : valid_headers;
        let hheaders_to_show = headers_to_show.length === 0 ? hheaders : headers_to_show;
        if (hheaders_to_show.length !== hheaders.length) {
            throw new Error("The length of headers_to_show should be the same as the length of headers");
        }
        

        // 如果 this.content 多于 100 行, 那么只显示前 100 行; 否则 全部显示
        let df_head
        if (this.content.shape[0] === 0) {
            return api.markdownTable(
                hheaders_to_show,
                [],
            )
        }
        else {
            df_head = this.content.head(Math.min(100, this.content.shape[0]));
            if (hheaders.includes("page")) {
                const rows = df_head.loc({columns: hheaders.filter(x => x !== "page")}).values as any[][];
                for (let i = 0; i < rows.length; i++) {
                    const cell = df_head.loc({rows: [df_head.index[i]], columns: ["page"]}).values as any[][];
                    const page_link = cell[0][0].file.link;
                    rows[i].push(page_link);
                }
                return api.markdownTable(
                    hheaders_to_show,
                    rows,
                )
            }
            else {
                const rows = df_head.loc({columns: hheaders}).values as any[][];
                return api.markdownTable(
                    hheaders_to_show,
                    rows,
                )
            }
        }
    }

}
