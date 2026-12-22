import { readPassage, type SchemeId, type WorkHint } from "./schemes.js";
import { BY_BOOK, MORALIA } from "./works-data.js";

/**
 * The works Binder knows the numbering of, by author and title: the scheme, what citations
 * call the work and where its numbers start and end. The classical works are from the
 * catalogue of the Perseus Digital Library (see works-data.ts); the others, and every short
 * title, we wrote ourselves.
 */
export interface KnownWork extends WorkHint {
  scheme: SchemeId;
  /** What citations call it: `Rep.` Empty when there is no usual short title. */
  short: string;
  /** Its first and last number, when it starts and ends on known ones. */
  range?: [from: string, to: string];
}

/** An author's works: `[titles, short title, from, to]`, the titles apart by `|`. */
interface Shelf {
  /** What the author goes by, in the languages our readers read. */
  names: string[];
  /** The scheme of a work by this author the list doesn't have, or a volume of several. */
  otherwise?: SchemeId;
  scheme: SchemeId;
  works: Array<
    [
      titles: string,
      short: string,
      from?: string,
      to?: string,
      more?: Partial<KnownWork>,
    ]
  >;
}

const SHELVES: Shelf[] = [
  {
    names: ["Plato", "Platon", "Platone", "Platón", "Platão"],
    scheme: "stephanus",
    otherwise: "stephanus",
    works: [
      ["Euthyphro|Euthyphron|Eutifrone", "Euthphr.", "2a", "16a"],
      ["Apology|Apologie|Apologia", "Ap.", "17a", "42a"],
      ["Crito|Kriton|Criton|Critone", "Cri.", "43a", "54e"],
      ["Phaedo|Phaidon|Phédon|Faidon|Fedone", "Phd.", "57a", "118a"],
      ["Cratylus|Kratylos|Cratyle|Cratilo", "Cra.", "383a", "440e"],
      ["Theaetetus|Theaitetos|Théétète|Teeteto", "Tht.", "142a", "210d"],
      ["Sophist|Sophistes|Le Sophiste|Sofista|Sofist", "Soph.", "216a", "268d"],
      ["Statesman|Politicus|Politikos|Le Politique|Staatsman", "Plt.", "257a", "311c"],
      ["Parmenides|Parménide|Parmenide", "Prm.", "126a", "166c"],
      ["Philebus|Philebos|Philèbe|Filebo", "Phlb.", "11a", "67b"],
      ["Symposium|Symposion|Banquet|Gastmahl|Simposio", "Symp.", "172a", "223d"],
      ["Phaedrus|Phaidros|Phèdre|Faidros|Fedro", "Phdr.", "227a", "279c"],
      [
        "Alcibiades 1|Alcibiades I|First Alcibiades|Alcibiades",
        "Alc. 1",
        "103a",
        "135e",
      ],
      ["Alcibiades 2|Alcibiades II|Second Alcibiades", "Alc. 2", "138a", "151c"],
      ["Hipparchus", "Hipparch.", "225a", "232c"],
      ["Lovers|Rival Lovers|Amatores", "Amat.", "132a", "139a"],
      ["Theages", "Theag.", "121a", "131a"],
      ["Charmides|Charmide", "Chrm.", "153a", "176d"],
      ["Laches|Lachès", "Lach.", "178a", "201c"],
      ["Lysis", "Lys.", "203a", "223b"],
      ["Euthydemus|Euthydemos|Euthydème", "Euthyd.", "271a", "307c"],
      ["Protagoras", "Prt.", "309a", "362a"],
      ["Gorgias", "Grg.", "447a", "527e"],
      ["Meno|Menon|Ménon|Menone", "Meno", "70a", "100c"],
      ["Greater Hippias|Hippias Major|Hippias Maior", "Hp. mai.", "281a", "304e"],
      ["Lesser Hippias|Hippias Minor", "Hp. mi.", "363a", "376c"],
      ["Ion", "Ion", "530a", "542b"],
      ["Menexenus|Menexenos|Ménexène", "Menex.", "234a", "249e"],
      ["Cleitophon|Clitophon", "Clit.", "406a", "410e"],
      [
        "Republic|Respublica|Politeia|La République|Der Staat|De Staat|Het bestel|La Repubblica|La República",
        "Rep.",
        "327a",
        "621d",
      ],
      ["Timaeus|Timaios|Timée|Timeo", "Ti.", "17a", "92c"],
      ["Critias|Kritias", "Criti.", "106a", "121c"],
      ["Minos", "Min.", "313a", "321d"],
      ["Laws|Leges|Nomoi|Les Lois|Die Gesetze|Wetten|Leggi", "Leg.", "624a", "969d"],
      ["Epinomis", "Epin.", "973a", "992e"],
      ["Letters|Epistles|Epistulae|Briefe|Lettres|Brieven", "Ep.", "309a", "363e"],
    ],
  },
  {
    names: ["Aristotle", "Aristoteles", "Aristote", "Aristotele", "Aristóteles"],
    scheme: "bekker",
    otherwise: "bekker",
    works: [
      [
        "Categories|Categoriae|Kategorien|Catégories|Categorieën",
        "Cat.",
        "1a1",
        "15b33",
      ],
      ["On Interpretation|De Interpretatione", "Int.", "16a1", "24b9"],
      ["Prior Analytics|Analytica Priora", "APr.", "24a10", "70b38"],
      ["Posterior Analytics|Analytica Posteriora", "APo.", "71a1", "100b17"],
      ["Topics|Topica|Topik", "Top.", "100a18", "164b19"],
      ["Sophistical Refutations|Sophistici Elenchi", "SE", "164a20", "184b8"],
      ["Physics|Physica|Physik|Physique|Fysica", "Phys.", "184a10", "267b26"],
      ["On the Heavens|De Caelo", "Cael.", "268a1", "313b23"],
      [
        "On Generation and Corruption|De Generatione et Corruptione",
        "GC",
        "314a1",
        "338b19",
      ],
      ["Meteorology|Meteorologica", "Mete.", "338a20", "390b22"],
      [
        "On the Soul|De Anima|Über die Seele|De l'âme|Over de ziel",
        "DA",
        "402a1",
        "435b25",
      ],
      ["Parva Naturalia", "Parv. nat.", "436a1", "480b30"],
      ["Sense and Sensibilia|De Sensu", "Sens.", "436a1", "449b4"],
      ["On Memory|De Memoria", "Mem.", "449b4", "453b11"],
      ["History of Animals|Historia Animalium", "HA", "486a5", "638b37"],
      ["Parts of Animals|De Partibus Animalium", "PA", "639a1", "697b30"],
      ["Movement of Animals|De Motu Animalium", "MA", "698a1", "704b3"],
      ["Progression of Animals|De Incessu Animalium", "IA", "704a4", "714b23"],
      ["Generation of Animals|De Generatione Animalium", "GA", "715a1", "789b20"],
      ["Problems|Problemata", "Pr.", "859a1", "967b27"],
      [
        "Metaphysics|Metaphysica|Metaphysik|Métaphysique|Metafysica",
        "Met.",
        "980a21",
        "1093b29",
      ],
      [
        "Nicomachean Ethics|Ethica Nicomachea|Nikomachische Ethik|Éthique à Nicomaque|Ethica|Ethica Nicomachea|Etica Nicomachea",
        "NE",
        "1094a1",
        "1181b23",
      ],
      ["Magna Moralia|Great Ethics", "MM", "1181a23", "1213b30"],
      ["Eudemian Ethics|Ethica Eudemia|Eudemische Ethik", "EE", "1214a1", "1249b25"],
      ["Virtues and Vices", "VV", "1249a26", "1251b37"],
      [
        "Politics|Politica|Politik|Les Politiques|La Politique",
        "Pol.",
        "1252a1",
        "1342b34",
      ],
      ["Economics|Oeconomica", "Oec.", "1343a1", "1353b27"],
      [
        "Rhetoric|Rhetorica|Rhetorik|Rhétorique|Retorica|Art of Rhetoric",
        "Rhet.",
        "1354a1",
        "1420b4",
      ],
      ["Poetics|Poetica|Poetik|Poétique|Ars Poetica", "Poet.", "1447a8", "1462b18"],
      [
        "Constitution of Athens|Constitution of the Athenians|Athenaion Politeia|Athenian Constitution",
        "Ath. Pol.",
        undefined,
        undefined,
        { scheme: "book" },
      ],
    ],
  },
  {
    names: ["Kant"],
    scheme: "akademie",
    otherwise: "akademie",
    works: [
      [
        "Critique of Pure Reason|Kritik der reinen Vernunft|Critique de la raison pure|Kritiek van de zuivere rede|Critica della ragion pura",
        "KrV",
        undefined,
        undefined,
        { scheme: "ab" },
      ],
      [
        "Groundwork of the Metaphysics of Morals|Groundwork for the Metaphysics of Morals|Groundwork|Grounding for the Metaphysics of Morals|Foundations of the Metaphysics of Morals|Grundlegung zur Metaphysik der Sitten|Fundering voor de metafysica van de zeden|Fondements de la métaphysique des mœurs",
        "G",
        "4:387",
        "4:463",
        { volume: "4" },
      ],
      ["Prolegomena|Prolégomènes", "Prol.", "4:255", "4:383", { volume: "4" }],
      [
        "Metaphysical Foundations of Natural Science|Metaphysische Anfangsgründe der Naturwissenschaft",
        "MAN",
        "4:467",
        "4:565",
        { volume: "4" },
      ],
      [
        "Critique of Practical Reason|Kritik der praktischen Vernunft|Critique de la raison pratique|Kritiek van de praktische rede",
        "KpV",
        "5:3",
        "5:163",
        { volume: "5" },
      ],
      [
        "Critique of the Power of Judgment|Critique of Judgment|Critique of Judgement|Critique of the Power of Judgement|Kritik der Urteilskraft|Critique de la faculté de juger|Kritiek van het oordeelsvermogen",
        "KU",
        "5:167",
        "5:485",
        { volume: "5" },
      ],
      [
        "Religion within the Boundaries of Mere Reason|Religion within the Bounds of Bare Reason|Religion within the Limits of Reason Alone|Die Religion innerhalb der Grenzen der bloßen Vernunft",
        "RGV",
        "6:3",
        "6:202",
        { volume: "6" },
      ],
      [
        "Metaphysics of Morals|Metaphysik der Sitten|Doctrine of Virtue|Metafysica van de zeden",
        "MS",
        "6:205",
        "6:493",
        { volume: "6" },
      ],
      [
        "Conflict of the Faculties|Streit der Fakultäten",
        "SF",
        "7:5",
        "7:116",
        { volume: "7" },
      ],
      [
        "Anthropology from a Pragmatic Point of View|Anthropologie in pragmatischer Hinsicht",
        "Anth.",
        "7:119",
        "7:333",
        { volume: "7" },
      ],
      [
        "Idea for a Universal History|Idee zu einer allgemeinen Geschichte",
        "IaG",
        "8:17",
        "8:31",
        { volume: "8" },
      ],
      [
        "What is Enlightenment|Was ist Aufklärung|Wat is Verlichting",
        "WA",
        "8:35",
        "8:42",
        { volume: "8" },
      ],
      [
        "Perpetual Peace|Zum ewigen Frieden|Vers la paix perpétuelle|Naar de eeuwige vrede",
        "ZeF",
        "8:343",
        "8:386",
        { volume: "8" },
      ],
    ],
  },
  {
    names: ["Descartes", "Cartesius"],
    scheme: "at",
    otherwise: "at",
    works: [
      [
        "Meditations|Meditationes|Méditations|Meditaties|Meditationen",
        "Med.",
        "AT VII 1",
        "AT VII 90",
        { volume: "VII" },
      ],
      [
        "Discourse on Method|Discourse on the Method|Discours de la méthode|Over de methode",
        "Disc.",
        "AT VI 1",
        "AT VI 78",
        { volume: "VI" },
      ],
      [
        "Passions of the Soul|Les passions de l'âme|Passies van de ziel",
        "Pass.",
        "AT XI 291",
        "AT XI 497",
        { volume: "XI" },
      ],
      [
        "Rules for the Direction|Regulae",
        "Reg.",
        "AT X 359",
        "AT X 472",
        { volume: "X" },
      ],
      [
        "Principles of Philosophy|Principia Philosophiae",
        "Princ.",
        undefined,
        undefined,
        { volume: "VIIIA" },
      ],
    ],
  },
  {
    names: ["Wittgenstein"],
    scheme: "section",
    works: [
      [
        "Philosophical Investigations|Philosophische Untersuchungen|Filosofische onderzoekingen|Recherches philosophiques",
        "PI",
      ],
      ["Tractatus", "TLP", undefined, undefined, { scheme: "decimal" }],
      [
        "On Certainty|Über Gewissheit|Über Gewißheit|Over zekerheid|De la certitude",
        "OC",
      ],
      ["Zettel", "Z"],
      ["Remarks on the Philosophy of Psychology", "RPP"],
    ],
  },
  {
    names: ["Nietzsche"],
    scheme: "section",
    works: [
      [
        "Beyond Good and Evil|Jenseits von Gut und Böse|Voorbij goed en kwaad|Par-delà bien et mal|Par-delà le bien et le mal",
        "BGE",
      ],
      [
        "Gay Science|Joyful Wisdom|Fröhliche Wissenschaft|Vrolijke wetenschap|Le gai savoir",
        "GS",
      ],
      ["Daybreak|Dawn|Morgenröte|Morgenrood|Aurore", "D"],
      [
        "Human, All Too Human|Menschliches, Allzumenschliches|Menselijk, al te menselijk|Humain, trop humain",
        "HH",
      ],
      ["Antichrist|Anti-Christ|Der Antichrist", "A"],
      [
        "Birth of Tragedy|Geburt der Tragödie|Geboorte van de tragedie|Naissance de la tragédie",
        "BT",
      ],
      ["Will to Power|Wille zur Macht|Wil tot macht", "WP"],
      [
        "Genealogy of Morals|Genealogy of Morality|Genealogie der Moral|Genealogie van de moraal|Généalogie de la morale",
        "GM",
        undefined,
        undefined,
        { scheme: "book" },
      ],
    ],
  },
  {
    names: ["Hegel"],
    scheme: "section",
    works: [
      [
        "Philosophy of Right|Philosophie des Rechts|Rechtsphilosophie|Philosophie du droit|Rechtsfilosofie",
        "PR",
      ],
      ["Encyclopaedia|Encyclopedia|Enzyklopädie|Encyclopedie|Encyclopédie", "Enc."],
      [
        "Phenomenology of Spirit|Phenomenology of Mind|Phänomenologie des Geistes|Fenomenologie van de geest",
        "PhS",
      ],
    ],
  },
  {
    names: ["Leibniz"],
    scheme: "section",
    works: [
      ["Monadology|Monadologie", "Mon."],
      ["Discourse on Metaphysics|Discours de métaphysique", "DM"],
      ["Theodicy|Théodicée|Theodizee", "Theod."],
    ],
  },
  {
    names: ["Schopenhauer"],
    scheme: "section",
    works: [["World as Will|Welt als Wille|Wereld als wil", "WWR"]],
  },
  {
    names: ["Husserl"],
    scheme: "section",
    works: [
      ["Ideas|Ideen", "Ideas"],
      ["Crisis of European Sciences|Krisis der europäischen Wissenschaften", "Crisis"],
      ["Cartesian Meditations|Cartesianische Meditationen", "CM"],
    ],
  },
  {
    names: ["Locke"],
    scheme: "book",
    works: [
      [
        "Essay Concerning Human Understanding|Essay Concerning Humane Understanding",
        "Essay",
      ],
      ["Two Treatises", "TT"],
      ["Second Treatise", "ST", undefined, undefined, { scheme: "section" }],
    ],
  },
  {
    names: ["Hume"],
    scheme: "book",
    works: [
      ["Treatise of Human Nature|Traktaat over de menselijke natuur", "T"],
      [
        "Enquiry Concerning Human Understanding|Inquiry Concerning Human Understanding",
        "EHU",
      ],
      [
        "Enquiry Concerning the Principles of Morals|Inquiry Concerning the Principles of Morals",
        "EPM",
      ],
    ],
  },
  {
    names: ["Cicero"],
    scheme: "book",
    works: [
      ["On the Laws|De Legibus", "Leg."],
      [
        "On Friendship|De Amicitia|Laelius",
        "Amic.",
        undefined,
        undefined,
        { scheme: "section" },
      ],
      [
        "On Old Age|De Senectute|Cato Maior",
        "Sen.",
        undefined,
        undefined,
        { scheme: "section" },
      ],
    ],
  },
  { names: ["Hobbes"], scheme: "book", works: [["Leviathan", "Lev."]] },
  {
    names: ["Rousseau"],
    scheme: "book",
    works: [
      [
        "Social Contract|Contrat social|Maatschappelijk verdrag|Gesellschaftsvertrag",
        "SC",
      ],
    ],
  },
  {
    names: ["Smith"],
    scheme: "book",
    works: [
      ["Wealth of Nations", "WN"],
      ["Theory of Moral Sentiments", "TMS"],
    ],
  },
  { names: ["Montaigne"], scheme: "book", works: [["Essays|Essais", "Ess."]] },
  {
    names: ["Montesquieu"],
    scheme: "book",
    works: [["Spirit of the Laws|Esprit des lois", "EL"]],
  },
  {
    names: ["Augustine", "Augustinus", "Augustin", "Agostino"],
    scheme: "book",
    works: [
      ["Confessions|Confessiones|Belijdenissen|Bekenntnisse", "Conf."],
      ["City of God|De Civitate Dei|Cité de Dieu|Stad van God|Gottesstaat", "Civ. Dei"],
      ["On the Trinity|De Trinitate", "Trin."],
    ],
  },
  {
    names: ["Aquinas", "Thomas von Aquin", "Thomas van Aquino", "Thomas d'Aquin"],
    scheme: "summa",
    works: [
      ["Summa Theologiae|Summa Theologica|Somme théologique", "ST"],
      ["Summa contra Gentiles", "SCG", undefined, undefined, { scheme: "book" }],
    ],
  },
  {
    names: ["Dante", "Alighieri"],
    scheme: "book",
    works: [
      ["Inferno|Hell", "Inf."],
      ["Purgatorio|Purgatory", "Purg."],
      ["Paradiso|Paradise", "Par."],
    ],
  },
  {
    names: ["Milton"],
    scheme: "book",
    works: [
      ["Paradise Lost", "PL"],
      ["Paradise Regained", "PR"],
    ],
  },
  {
    names: ["Diels", "Kranz"],
    scheme: "dk",
    works: [["Fragmente der Vorsokratiker", ""]],
  },
  {
    names: ["Shakespeare"],
    scheme: "act",
    works: [
      ["Hamlet", "Ham."],
      ["Macbeth", "Mac."],
      ["Othello", "Oth."],
      ["King Lear", "Lr."],
      ["Romeo and Juliet|Romeo en Julia", "Rom."],
      ["Midsummer Night's Dream", "MND"],
      ["Tempest", "Tmp."],
      ["Merchant of Venice", "MV"],
      ["As You Like It", "AYL"],
      ["Twelfth Night", "TN"],
      ["Julius Caesar", "JC"],
      ["Antony and Cleopatra", "Ant."],
      ["Coriolanus", "Cor."],
      ["Henry V", "H5"],
      ["Richard II", "R2"],
      ["Richard III", "R3"],
      ["Much Ado About Nothing", "Ado"],
      ["Measure for Measure", "MM"],
      ["Winter's Tale", "WT"],
      ["Taming of the Shrew", "Shr."],
      ["Troilus and Cressida", "Tro."],
      ["Titus Andronicus", "Tit."],
      ["Timon of Athens", "Tim."],
      ["Cymbeline", "Cym."],
    ],
  },
];

/** Usual short titles for works of the Perseus catalogue, by author and one of the titles. */
const SHORT: Record<string, string> = {
  "Homer/Iliad": "Il.",
  "Homer/Odyssey": "Od.",
  "Herodotus/Histories": "Hdt.",
  "Thucydides/History of the Peloponnesian War": "Thuc.",
  "Xenophon/Memorabilia": "Mem.",
  "Xenophon/Anabasis": "An.",
  "Xenophon/Hellenica": "Hell.",
  "Xenophon/Cyropaedia": "Cyr.",
  "Xenophon/Oeconomicus": "Oec.",
  "Diogenes Laertius/Lives of Eminent Philosophers": "D.L.",
  "Epictetus/Discourses": "Disc.",
  "Epictetus/Encheiridion": "Ench.",
  "Marcus Aurelius/Ad Se Ipsum": "Med.",
  "Polybius/Histories": "Polyb.",
  "Strabo/Geography": "Strabo",
  "Josephus/Jewish Antiquities": "AJ",
  "Josephus/The Jewish War": "BJ",
  "Longinus/On the Sublime": "Subl.",
  "Eusebius/Ecclesiastical History": "Hist. eccl.",
  "Virgil/Aeneid": "Aen.",
  "Virgil/Georgics": "G.",
  "Ovid/Metamorphoses": "Met.",
  "Ovid/Fasti": "Fast.",
  "Ovid/Ars Amatoria": "Ars am.",
  "Lucretius/De Rerum Natura": "Lucr.",
  "Livy/Ab urbe condita": "Livy",
  "Caesar/Gallic War": "B Gall.",
  "Caesar/Civil War": "B Civ.",
  "Cicero/De Republica": "Rep.",
  "Cicero/De Officiis": "Off.",
  "Cicero/De Finibus Bonorum et Malorum": "Fin.",
  "Cicero/De Natura Deorum": "Nat. D.",
  "Cicero/De Oratore": "De or.",
  "Cicero/Tusculanae Disputationes": "Tusc.",
  "Seneca/Epistulae": "Ep.",
  "Seneca/De Beneficiis": "Ben.",
  "Seneca/De Clementia": "Clem.",
  "Tacitus/Annales": "Ann.",
  "Tacitus/Historiae": "Hist.",
  "Tacitus/Germania": "Germ.",
  "Tacitus/Agricola": "Agr.",
  "Quintilian/Institutio Oratoria": "Inst.",
  "Gellius/Noctes Atticae": "NA",
  "Lucan/Civil War": "Luc.",
  "Vitruvius Pollio/De architectura": "De arch.",
  "Boethius/De consolatione philosophiae": "Cons.",
};

/** Titles in our readers' languages the catalogue doesn't have, by author and one of its titles. */
const ALSO: Record<string, string> = {
  "Homer/Iliad": "Iliade|Ilias",
  "Homer/Odyssey": "Odyssee|Odyssée|Odissea",
  "Herodotus/Histories": "Historiën|Historien|History|L'Enquête",
  "Thucydides/History of the Peloponnesian War":
    "Peloponnesian War|Peloponnesische oorlog|Peloponnesischer Krieg",
  "Marcus Aurelius/Ad Se Ipsum":
    "Meditations|Persoonlijke notities|Selbstbetrachtungen|Pensées",
  "Virgil/Aeneid": "Aeneis|Énéide",
  "Ovid/Metamorphoses": "Metamorphosen|Métamorphoses",
  "Lucretius/De Rerum Natura":
    "Nature of Things|Nature of the Universe|Natuur van de dingen",
  "Boethius/De consolatione philosophiae":
    "Consolation of Philosophy|Vertroosting van de filosofie|Trost der Philosophie",
  "Epictetus/Encheiridion": "Enchiridion|Handboekje",
  "Cicero/De Officiis": "On Duties",
  "Cicero/De Finibus Bonorum et Malorum": "On Ends|On Moral Ends",
  "Cicero/De Natura Deorum": "Nature of the Gods",
  "Cicero/De Republica": "On the Republic|On the Commonwealth",
  "Cicero/Tusculanae Disputationes": "Tusculan Disputations",
  "Seneca/Epistulae":
    "Letters from a Stoic|Moral Letters|Letters on Ethics|Epistulae Morales",
  "Quintilian/Institutio Oratoria": "Orator's Education",
  "Gellius/Noctes Atticae": "Attic Nights",
};

/** Works with chapters and verses, known by their titles whoever's name is on them. */
const SCRIPTURE: Array<[titles: string, short: string]> = [
  [
    "Bible|Bijbel|Bibel|La Bible|Biblia|New Testament|Old Testament|Nieuwe Testament|Oude Testament|Neues Testament|Altes Testament|Novum Testamentum",
    "",
  ],
  ["Quran|Qur'an|Qur’an|Koran|Coran", "Qur."],
];

interface Entry {
  names: string[];
  title: string;
  work: KnownWork;
}

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

let entries: Entry[] | null = null;
/** Every title of every work, the longest first: `Alcibiades II` before `Alcibiades`. */
function index(): Entry[] {
  if (entries) return entries;
  const list: Entry[] = [];
  const put = (names: string[], titles: string, work: KnownWork) => {
    for (const title of new Set(titles.split("|").map(plain)))
      if (title) list.push({ names: names.map(plain), title, work });
  };
  for (const shelf of SHELVES)
    for (const [titles, short, from, to, more] of shelf.works)
      put(shelf.names, titles, {
        scheme: shelf.scheme,
        short,
        ...(from && to ? { range: [from, to] } : {}),
        ...more,
      });
  const plutarch = ["Plutarch", "Plutarchus", "Plutarchos", "Plutarque", "Plutarco"];
  for (const [titles, from, to] of MORALIA)
    put(plutarch, titles, { scheme: "stephanus", short: "Mor.", range: [from, to] });
  put(plutarch, "Moralia|Œuvres morales", {
    scheme: "stephanus",
    short: "Mor.",
    range: ["1a", "1147a"],
  });
  for (const [names, works] of BY_BOOK)
    for (const titles of works) {
      const keys = titles
        .split("|")
        .flatMap((title) => names.map((name) => plain(`${name}/${title}`)));
      const find = (table: Record<string, string>) =>
        Object.entries(table).find(([key]) => keys.includes(plain(key)))?.[1] ?? "";
      put(names, [titles, find(ALSO)].filter(Boolean).join("|"), {
        scheme: "book",
        short: find(SHORT),
      });
    }
  return (entries = list.sort((a, b) => b.title.length - a.title.length));
}

const holds = (text: string, words: string) => ` ${text} `.includes(` ${words} `);

/**
 * The work an author and a title name, when it is one with numbers of its own. The author's
 * name may be in the title instead, as in “The Republic of Plato”. A volume of several of
 * Plato's, Aristotle's, Kant's or Descartes' works has their scheme and no short title.
 */
export function knownWork(authors: string[], title: string): KnownWork | null {
  const name = plain(title);
  if (!name) return null;
  const by = authors.map(plain);
  // “The Republic of Plato” or “Plato: Republic”, by its translator; not “Plato's Republic: a study”.
  const lead = plain(/^([^:]+):/.exec(title)?.[1] ?? "");
  const wrote = (e: Entry) =>
    e.names.some(
      (n) =>
        by.some((author) => holds(author, n)) ||
        lead === n ||
        new RegExp(`^(?:\\p{L}{1,3} )?${e.title} (?:of|by|van|von|de) ${n}$`, "u").test(
          name,
        ),
    );
  const found = index().filter((e) => holds(name, e.title) && wrote(e));
  if (found.length) {
    const best = found[0].work;
    // “Euthyphro, Apology, Crito”: several works, each with a short title of its own.
    const several = found.some(
      (e) =>
        e.work !== best &&
        !holds(found[0].title, e.title) &&
        e.work.short !== best.short,
    );
    return several ? { scheme: best.scheme, short: "" } : best;
  }
  for (const [titles, short] of SCRIPTURE)
    if (
      titles.split("|").some((t) => holds(name, plain(t)) && name.split(" ").length < 6)
    )
      return { scheme: "verse", short };
  const shelf = SHELVES.find(
    (s) =>
      s.otherwise &&
      s.names.some((n) => by.length > 0 && by.every((a) => holds(a, plain(n)))),
  );
  return shelf?.otherwise ? { scheme: shelf.otherwise, short: "" } : null;
}

/** The range of a known work as places, for reading its numbers from a page. */
export function rangeOf(work: KnownWork) {
  if (!work.range) return null;
  const [from, to] = work.range.map(
    (n) => readPassage(work.scheme, n, work)?.spans[0].from,
  );
  return from && to ? { from, to } : null;
}
