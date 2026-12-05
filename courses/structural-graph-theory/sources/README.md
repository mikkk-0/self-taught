# Источники и выбор материалов

Проверено 2026-12-05. Сначала выполнен поиск существующих курсов и текстов, затем составлена программа и написано собственное изложение. Видеозаписи не просмотрены и не считаются прочитанными источниками. Ни одна книга или полный курс не объявляются изученными целиком.

## Основная рекомендация и сравнение

| Источник | Сильная сторона | Предпосылки и ограничение для самостоятельного обучения | Роль здесь |
| --- | --- | --- | --- |
| [Reinhard Diestel, *Graph Theory*, Free Preview, страница Sixth edition 2025](https://www.diestel-graph-theory.com/basic.html) | Строгий связный язык, доказательства связности, планарности, perfect graphs и treewidth, упражнения | Некоторые доказательства плотные; большие минорные результаты вводятся обзорно. Официальные подсказки не следует считать частью свободного preview | Базовая книга для 01–13,18,20,28,30 |
| [Jiří Fiala, *Graph minors, decompositions and algorithms*, 19.07.2026](https://kam.mff.cuni.cz/~fiala/ASTG/tw.pdf) | Переход от миноров к ширинам и алгоритмам, много упражнений, сравнительные декомпозиции | Не покрывает экспандеры и весь топологический ввод. На обложке решения предлагаются преподавателям, публичного полного комплекта не установлено | Основная лекционная основа ширин 10–19 |
| [Jeff Erickson, *One-Dimensional Computational Topology*, Spring 2023](https://jeffe.cs.illinois.edu/teaching/comptop/2023/schedule.html) | Darts, rotation systems, duality, tree–cotree, пути и потоки; доступны notes, упражнения и ссылки на видео | Полный курс значительно шире графового маршрута; часть новых notes помечена автором как незавершённая. Видео не просмотрены | Топологический язык 05–09,14 |
| [Erickson, *Treewidth*, 2009, 6 страниц](https://jeffe.cs.illinois.edu/teaching/comptop/2009/notes/treewidth.pdf) | Очень компактная цепочка radius → treewidth → Baker и поверхности | Некоторые проверки оставлены читателю и встречаются отличия конвенций; не годится единственной самостоятельной основой | Развёрнут в 14,19,27 |
| [Hoory, Linial, Wigderson, *Expander Graphs and their Applications*, draft 03.05.2006](https://www.ias.edu/sites/default/files/math/csdm/05-06/shoory_expander_graphs_and_their_applications.pdf) | Объединяет комбинаторный, спектральный и вероятностный взгляды, Cheeger и zig-zag | Используется именно этот draft, а не неотличённая финальная журнальная пагинация. Много дополнительных направлений; обзор не является листками с открытыми решениями | Основной источник 22–27; собственные упражнения и seed |
| [Zdeněk Dvořák, *Theory of graph minors*, notes 2020](https://iuuk.mff.cuni.cz/~rakdver/index.php?subject=minory&which=uceni) | Продвинутый курс с конспектами, заданиями, материалами по tangles, grids, flat wall, Structure Theorem | Начинается уже с tangle/minor machinery; как первый вход слишком резок. Полная серия Graph Minors не заменена девятью страницами overview | Углубление 18,20 и маршрут после курса |

Выбор нескольких основ сделан по зависимости тем и полноте доказательств, а не по престижу вуза. Самостоятельный курс заполняет локальные пропуски источников; собственные задачи не приписываются вузам.

## Точные прочитанные части и статус

Во всех новых источниках ниже открыты реальные тексты, прочитаны используемые формулировки и указанные фрагменты доказательств. Статус **частичное чтение**, не полное чтение источника. Прямая загрузка из локальной среды не прошла из-за недоступного DNS; поэтому новые PDF здесь не объявляются скачанными. Ранее сохранённый preview Diestel Ch12 в проекте существует отдельно; его извлечённый текст также прочитан. Копии защищённых книг в публичный комплект не включены.

| ID | Проверенные фрагменты | Использование |
| --- | --- | --- |
| D | [Ch1](https://www.math.uni-hamburg.de/home/diestel/books/graph.theory/preview/Ch1.pdf), §1.9, теоремы 1.9.4–1.9.5; [Ch2](https://www.math.uni-hamburg.de/home/diestel/books/graph.theory/preview/Ch2.pdf), §§2.3–2.4, теоремы 2.3.2,2.4.3; [Ch3](https://www.math.uni-hamburg.de/home/diestel/books/graph.theory/preview/Ch3.pdf), §§3.1–3.3 выборочно; [Ch4](https://www.math.uni-hamburg.de/home/diestel/books/graph.theory/preview/Ch4.pdf), §§4.1–4.6 выборочно; [Ch5](https://www.math.uni-hamburg.de/home/diestel/books/graph.theory/preview/Ch5.pdf), §5.1, §5.5, включая replication и weak perfect theorem; [Ch12](https://www.math.uni-hamburg.de/home/diestel/books/graph.theory/preview/Ch12.pdf), §§12.1–12.6,12.8 выборочно, локально подробно §§12.3–12.4 | Алгебра циклов/разрезов; основа связности/планарности; теоремы о ширине; большие внешние результаты |
| F | [PDF](https://kam.mff.cuni.cz/~fiala/ASTG/tw.pdf), §§1.1–1.2,2,3.1,3.3,3.5–3.7,4.1–4.3 и 5.1–5.4 выборочно; особенно теоремы 3.21–3.22 (brambles),3.25–3.26 (grids),4.7 (branchwidth) | 10–19; формулировки и развёрнутые локальные доказательства. PDF с.25 сверена визуально для surgery в bramble proof |
| E23 | [*Planar Graphs*](https://jeffe.cs.illinois.edu/teaching/comptop/2023/notes/09-planar-graphs.html), [*Planar Tree-Cotree Decompositions*](https://jeffe.cs.illinois.edu/teaching/comptop/2023/notes/10-planar-tree-cotree.html), [*Planar Separators*](https://jeffe.cs.illinois.edu/teaching/comptop/2023/notes/14-planar-separators.html), определения и основные аргументы выбранных разделов | 05–09,14; собственные линейные и сепараторные реконструкции |
| E09 | PDF *Treewidth*, §§11.1–11.4 выборочно, особенно леммы 11.5–11.6 и теорема 11.8; страница PDF 4 сверена визуально | 14,19,27. Проверка running intersection раскрыта подробнее источника; его нестандартные/несогласованные индексы k-tree не перенесены |
| H | Draft, §§2.1,2.3–2.4,3.1,4.1–4.5,7.1,9.1–9.3 выборочно; полностью просмотрены используемые шаги Cheeger и операторного zig-zag; PDF с.41 сверена визуально | 22–27. Собственные proof variants: d=30, hitting bound, Fourier seed, tensor recursion и charging |
| V | [Lecture 1](https://iuuk.mff.cuni.cz/~rakdver/minory/lesson1-overviewtw.pdf), §§2–3 и обзор целей; [Lecture 8](https://iuuk.mff.cuni.cz/~rakdver/minory/lesson8-proof.pdf), определения society/vortex и local/global structure statements, с.1–3 | 18,20. Остальная серия указана для продолжения, не объявлена прочитанной |

## Дополнительные первоисточники

| ID / источник | Версия, прочитанные части и доступность | Роль |
| --- | --- | --- |
| GKM — [Gutwenger, Klein, Mutzel, *Planarity Testing and Optimal Edge Insertion with Embedding Constraints*](https://jgaa.info/index.php/jgaa/article/download/paper160/2805) | JGAA 12(1), 73–95, 2008; §2, печатные с.76–77. [Страница журнала](https://jgaa.info/index.php/jgaa/article/view/paper160) указывает CC BY 4.0 | SPQR, полюса, virtual edges и пространства вложений. Более ранняя статья Gutwenger–Mutzel GD 2000 найдена, но закрытая издательская версия не используется как будто прочитанная |
| O — [Sang-il Oum, *Rank-width: Algorithmic and structural results*](https://arxiv.org/pdf/1601.03800) | arXiv:1601.03800v2, 27.07.2016; §§1–2, определения cut-rank и теорема 2.1 | Лекция 16; clique-width не отождествляется с NLC-width из другого источника |
| HP — [Michel Habib, Christophe Paul, *A survey of the algorithmic aspects of modular decomposition*](https://www.irif.fr/~habib/Documents/HP10.pdf) | Computer Science Review 4 (2010), 41–59; §§2–3, определения modules, strong modules, quotient и Gallai classification | Лекция 28. Используется журнальный PDF, а не другая пагинация arXiv |
| Z — [Yufei Zhao, *Graph Theory and Additive Combinatorics*](https://yufeizhao.com/gtacbook/gtacbook.pdf) | Авторская версия 18.06.2024 книги 2023; §§2.1–2.3, в частности теоремы 2.1.9,2.2.1,2.3.1 и energy increment | Лекция 29. Взвешенная версия разбиения и все нужные подсчёты даны заново; equitable form не импортируется без доказательства |
| GKS — [Martin Grohe, Stephan Kreutzer, Sebastian Siebertz, *Deciding first-order properties of nowhere dense graphs*](https://arxiv.org/pdf/1311.3899) | arXiv:1311.3899v2, 27.01.2014; §§1–3, определения depth-r minors, effective nowhere dense, теорема 1.1 и замечание 3.2 | Лекция 21. Полный алгоритмический proof не прочитан и не заявляется воспроизведённым |

Дополнительно найдены [MIT 18.217, Fall 2019, lecture notes](https://ocw.mit.edu/courses/18-217-graph-theory-and-additive-combinatorics-fall-2019/pages/lecture-notes/) и [курс экспандеров Linial–Wigderson](https://www.boazbarak.org/expandercourse/). Страницы/описания обнаружены, но некоторые прямые обращения MIT были недоступны; для regularity прочитан доступный авторский текст Zhao. Варшавские ссылки *Measuring sparsity* найдены, но прямое открытие не удалось; они не подменяют реально прочитанную статью GKS.

## Конвенции и происхождение

- Разрез $\delta(\varnothing)$ у нас разрешён как пустой элемент пространства. Некоторые книги называют разрезом только непустое разбиение сторон; пространство при этом всё равно содержит нуль.
- Ширина мешка — его размер минус один. Точные значения в source не переносятся при другом соглашении.
- Tangle в 20 — вершинная версия с запретом покрытия вершин тремя малыми сторонами. Dvořák использует рёберные подграфы; численные параметры его примеров не смешаны с нашими.
- В экспандерах различаются $A$, $P=A/d$, ненормированный и нормированный зазор. Во всём блоке 23–27 собственные значения относятся к $P$.
- Случайные перестановки и zig-zag дают портовые мультиграфы; простота результата не обещается. Диагональные порты случайного блуждания имеют явно отдельное соглашение о степени.
- Все 90 задач авторские. Разборы домашних задач также авторские; официальные решения университетских курсов не приписываются этому комплекту.
- Открытый доступ не трактуется как право перепечатать книги. Публичный курс содержит собственный математический текст и ссылки, без полных копий источников.
