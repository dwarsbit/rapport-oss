/**
 * The test set for the citation check's verdicts: passages of three works in
 * the public domain, each with a sentence its passage supports, one it
 * supports in part, one it doesn't speak of and one it speaks against.
 * `verdict.model.test.ts` asks a real model about every pair.
 */

import type { Judgement } from "./run";

export interface VerdictSource {
  label: string;
  passages: {
    text: string;
    /** A sentence for each verdict, as a writer would cite this passage. */
    claims: Record<Judgement["verdict"], string>;
  }[];
}

export const VERDICT_SOURCES: VerdictSource[] = [
  {
    label: "Mill 1859",
    passages: [
      {
        text: "But the peculiar evil of silencing the expression of an opinion is, that it is robbing the human race; posterity as well as the existing generation; those who dissent from the opinion, still more than those who hold it. If the opinion is right, they are deprived of the opportunity of exchanging error for truth: if wrong, they lose, what is almost as great a benefit, the clearer perception and livelier impression of truth, produced by its collision with error.",
        claims: {
          supported:
            "Mill holds that silencing an opinion harms those who reject it even more than those who hold it.",
          partly:
            "Mill argues that silencing an opinion robs the human race, which is why he wants censors punished by law.",
          not_found: "Mill thinks newspapers should be free of stamp duties.",
          otherwise: "For Mill, silencing a false opinion costs society nothing.",
        },
      },
      {
        text: "He who knows only his own side of the case, knows little of that. His reasons may be good, and no one may have been able to refute them. But if he is equally unable to refute the reasons on the opposite side; if he does not so much as know what they are, he has no ground for preferring either opinion.",
        claims: {
          supported:
            "According to Mill, someone who cannot answer the opposing arguments has no ground to prefer their own view.",
          partly:
            "Mill says that whoever knows only their own side knows little of it, as his survey of English students showed.",
          not_found: "Mill recommends that universities teach rhetoric before logic.",
          otherwise:
            "Mill holds that knowing your own side well is enough to justify your opinion.",
        },
      },
      {
        text: "No one pretends that actions should be as free as opinions. On the contrary, even opinions lose their immunity, when the circumstances in which they are expressed are such as to constitute their expression a positive instigation to some mischievous act. An opinion that corn-dealers are starvers of the poor, or that private property is robbery, ought to be unmolested when simply circulated through the press, but may justly incur punishment when delivered orally to an excited mob assembled before the house of a corn-dealer.",
        claims: {
          supported:
            "Mill accepts that an opinion may be punished when it is voiced so as to incite a harmful act.",
          partly:
            "Mill allows punishing an opinion voiced to an excited mob, and gives the example of a speech against a tax collector.",
          not_found:
            "Mill argues that juries, not judges, should decide cases of incitement.",
          otherwise: "For Mill, the expression of an opinion may never be restricted.",
        },
      },
      {
        text: "But, indeed, the dictum that truth always triumphs over persecution, is one of those pleasant falsehoods which men repeat after one another till they pass into commonplaces, but which all experience refutes. History teems with instances of truth put down by persecution. If not suppressed for ever, it may be thrown back for centuries.",
        claims: {
          supported: "Mill denies that truth always prevails against persecution.",
          partly: "Mill says that persecution has always suppressed truth for ever.",
          not_found: "Mill names the persecution of Socrates as the clearest case.",
          otherwise:
            "Mill is confident that truth always triumphs, even over persecution.",
        },
      },
      {
        text: "However unwillingly a person who has a strong opinion may admit the possibility that his opinion may be false, he ought to be moved by the consideration that however true it may be, if it is not fully, frequently, and fearlessly discussed, it will be held as a dead dogma, not a living truth.",
        claims: {
          supported:
            "Mill warns that a true opinion that goes undiscussed is held as a dead dogma.",
          partly:
            "Mill warns that an undiscussed opinion becomes a dead dogma within a single generation.",
          not_found: "Mill thinks religious instruction should be left to parents.",
          otherwise:
            "Mill holds that a true opinion keeps its force whether or not it is discussed.",
        },
      },
    ],
  },
  {
    label: "Locke 1689",
    passages: [
      {
        text: "The care of souls cannot belong to the civil magistrate, because his power consists only in outward force; but true and saving religion consists in the inward persuasion of the mind, without which nothing can be acceptable to God. And such is the nature of the understanding, that it cannot be compelled to the belief of anything by outward force.",
        claims: {
          supported:
            "Locke argues that the magistrate cannot have the care of souls, because belief cannot be compelled by force.",
          partly:
            "Locke argues that the magistrate's power is outward force, which is why he may regulate worship but not belief.",
          not_found:
            "Locke proposes that dissenting ministers be paid from public funds.",
          otherwise:
            "Locke holds that the magistrate can bring people to true belief by penalties.",
        },
      },
      {
        text: "Lastly, those are not at all to be tolerated who deny the being of a God. Promises, covenants, and oaths, which are the bonds of human society, can have no hold upon an atheist. The taking away of God, though but even in thought, dissolves all.",
        claims: {
          supported:
            "Locke excludes atheists from toleration because oaths cannot bind them.",
          partly:
            "Locke excludes atheists and Catholics from toleration because oaths cannot bind them.",
          not_found: "Locke wants toleration extended to the American colonies.",
          otherwise:
            "Locke argues for toleration of every belief, including the denial of God.",
        },
      },
      {
        text: "A church, then, I take to be a voluntary society of men, joining themselves together of their own accord in order to the public worshipping of God in such manner as they judge acceptable to Him, and effectual to the salvation of their souls. I say it is a free and voluntary society. Nobody is born a member of any church.",
        claims: {
          supported:
            "Locke defines a church as a voluntary society that people join of their own accord.",
          partly:
            "Locke defines a church as a voluntary society, whose members he says number about a hundred in most parishes.",
          not_found: "Locke thinks bishops should be elected by their congregations.",
          otherwise: "For Locke, people are born into the church of their parents.",
        },
      },
    ],
  },
  {
    label: "Milton 1644",
    passages: [
      {
        text: "And though all the winds of doctrine were let loose to play upon the earth, so Truth be in the field, we do injuriously, by licensing and prohibiting, to misdoubt her strength. Let her and Falsehood grapple; who ever knew Truth put to the worse, in a free and open encounter?",
        claims: {
          supported:
            "Milton trusts that truth will not be worsted by falsehood in a free and open encounter.",
          partly:
            "Milton trusts truth to defeat falsehood in an open encounter, and therefore wants every licensing law repealed within the year.",
          not_found: "Milton praises the printers of Amsterdam for their independence.",
          otherwise:
            "Milton thinks licensing is needed because truth is too weak to meet falsehood openly.",
        },
      },
      {
        text: "For books are not absolutely dead things, but do contain a potency of life in them to be as active as that soul was whose progeny they are; nay, they do preserve as in a vial the purest efficacy and extraction of that living intellect that bred them. Who kills a man kills a reasonable creature, God's image; but he who destroys a good book, kills reason itself.",
        claims: {
          supported:
            "Milton says that whoever destroys a good book kills reason itself.",
          partly:
            "Milton says that destroying any book, good or bad, kills reason itself.",
          not_found: "Milton argues that books should be sold without a tax on paper.",
          otherwise:
            "Milton regards books as dead things without any life of their own.",
        },
      },
    ],
  },
];
