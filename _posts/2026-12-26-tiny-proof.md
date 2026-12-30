---
title: "Building a tiny proof checker"
layout: post
---

Everyone is constantly talking about [Lean](https://lean-lang.org/) these days.
Something about needing to generate large volumes of software and keep it
correct.

Lean is a programming language that doubles as a proof checker. For example,
here is a proof that implication is transitive (if A implies B and B implies C,
then A implies C):

<!--
section
variable (A B C : Prop) (ab : A -> B) (bc : B -> C)

example : A -> C := by
  intro ha
  apply bc
  apply ab
  exact ha
-->

```lean
theorem imp_trans0 (A B C : Prop): (A -> B) -> (B -> C) -> (A -> C) := by
  intro ab
  intro bc
  intro ha
  apply bc
  apply ab
  exact ha

#print imp_trans0
```

<div class="slides">
  <img src="/assets/img/lean-imp-0.png">
  <img src="/assets/img/lean-imp-1.png" hidden>
  <img src="/assets/img/lean-imp-2.png" hidden>
  <img src="/assets/img/lean-imp-3.png" hidden>
  <img src="/assets/img/lean-imp-4.png" hidden>
  <img src="/assets/img/lean-imp-5.png" hidden>
  <img src="/assets/img/lean-imp-6.png" hidden>
  <div>
    <button type="button" onclick="slide(this, -1)">&larr;</button>
    <button type="button" onclick="slide(this, 1)">&rarr;</button>
  </div>
</div>

<style>
.slides img { max-width: 100%; }
</style>

<script>
function slide(el, delta) {
 const root = el.closest(".slides");
 const imgs = root.querySelectorAll("img");
 let i = [...imgs].findIndex(img => !img.hidden);
 imgs[i].hidden = true;
 i = Math.max(0, Math.min(imgs.length - 1, i + delta));
 imgs[i].hidden = false;
}
</script>

You can see the `theorem` keyword---kind of like defining a function---with its
unnamed lambda parameters `A -> B` and `B -> C` and with its return type `A ->
C`, and its body after the `:=`.

I imagine most people are not writing Lean interactively these days, but it's a
cool experience. You start off with your theorem and there's an interactive
session, almost gdb-like, with all your various local variables, commands, and
so on. You can poke and prod at logic like it's memory locations.

Try it out with the above theorem on [Lean
playground](https://live.lean-lang.org/#codez=C4Cwpg9gTmC2AEBLWAHA%2BsKBDAdgZwAZ4AKAQXgCF4BheALngAUoIUBKek8gWgD5KOfElSHVB%2FMvFEc6AXngAjAJ4AoePDzQoSoA).
You will see the theorem signature but with a body of `sorry`. The website will
download Lean to run in your browser. When it loads, start poking at it. Try
deleting the `sorry` and manually typing out the body above, line by line,
watching the state change on the right.

To learn Lean and get a feeling for formal methods, I tried following some
tutorials. I played the [Natural Number
Game](https://adam.math.hhu.de/g/leanprover-community/nng4), which was really
neat, but I had a hard time getting into it. I struggle with new notation,
especially when I am lacking the theoretical background for the topic. And I
felt a little bit like I was re-doing 8th grade math, poorly (through no fault
of NNG guy).

Like what is `intro`? `apply`? `exact`?

So I read a little more and learned that the whole thing is about types. If you
can state your theorem as a type signature in the Lean language (as we did
above), and you can write a function that type checks to that signature, then
you have written a proof of your theorem. You don't have to even run the
program: it's an existence proof. That helped me understand a little of the
background but not the funny new words.

I read some more and figured out that there is a distinction between Lean-core
and Lean-prover. The core is an elaborate type checker. Then on top of it there
is this "tactics engine" that helps you generate the proof-program. Some of it
is pretty mechanical like `intro` and `apply` but other tactics are more
magical, like `grind`.

(As an aside, this notion of tactics seems to stem from this thing called Logic
for Computable Functions (LCF) in Edinburgh[^lcf] in the 1970s.)

[^lcf]: See [Edinburgh LCF](https://github.com/theoremprover-museum/LCF77) and
    [Cambridge LCF](https://github.com/kohlhase/CambridgeLCF).

I didn't like writing things like `apply` without understanding what they did behind the
scenes, so here is a second version of the above theorem. Instead of writing
abbreviated words and appreviated variables all the time, it now has a lambda
term in it `(lambda (ha) (bc (ab ha)))`:


```lean
theorem imp_trans1 (A B C : Prop): (A -> B) -> (B -> C) -> (A -> C) := by
  intro ab
  intro bc
  exact fun ha : A => bc (ab ha)

#print imp_trans1
```

You can also add type annotations `intro (ab : A -> B)` if you want to keep
things straight for yourself but Lean has type inference.

From `imp_trans1`, you can sort of start to see the code but perhaps not the
whole picture. There are still `intro` doing things behind your back. So we
pull back the curtain more. Here I am adding types to the lambda parameters:

```lean
theorem imp_trans2 (A B C : Prop): (A -> B) -> (B -> C) -> (A -> C) := by
  exact fun ab : A -> B =>
          fun bc : B -> C =>
            fun ha : A =>
              bc (ab ha)

#print imp_trans2
```

As a reminder, you don't need to annotate lambda terms with types. We are
doing it because later in this post we implement a language where it's
required.

One tactic left! Just an `exact`. And we give the `exact` this new lambda term
`(lambda (ab) (lambda (bc) (lambda (ha) (bc (ab ha)))))`.

From `imp_trans2` you can really start to see a correspondence between the
program and its type. Working outside in for the lambda parameters and then
inside out for the applications,

* `ab : A -> B`
* `bc : B -> C`
* `ha : A`
* `(ab ha) : B`
* `bc (ab ha) : C`

Because we have constructed a program with a type matching the theorem's
signature, we have proven the theorem. All the tactics were to a) avoid manually
constructing lambdas and b) support an interactive theorem proving environment.

Last, here is the same program with `by` and `exact` removed. Since we are
providing the whole function, we don't even need tactics.

```lean
theorem imp_trans3 (A B C : Prop): (A -> B) -> (B -> C) -> (A -> C) :=
  fun ab : A -> B =>
    fun bc : B -> C =>
      fun ha : A =>
        bc (ab ha)

#print imp_trans3
```

But I said I was not sure about my footing with this whole theorem proving
thing. Partially because I don't know much about math and stuff but also
partially because I don't have a good model of how the thing works internally.

One surefire way for me to do that is to reimplement (part of) Lean. I started
reading about the math behind Lean but my eyes glazed over a bit when I was
trying to read about the calculus of constructions, `BVar`, weak-head normal
form, `MVarId`, blah blah. It was too much and too fast.

So I went smaller. Much smaller. I implemented a tiny "proof checker" on top of
the simply-typed lambda calculus (STLC). It really helped me. I got enough of a
footing to even understand the introduction to this post. I hope you will too.

## Simply-typed lambda calculus

Welcome back to the stone age. All we have is rocks to bang together. The
[Wikipedia page](https://en.wikipedia.org/wiki/Simply_typed_lambda_calculus) is
a tad dry but tells us that we have two kinds of things to work with: *types*
and *expressions*. (And remember, types=theorems and expressions=proofs.)

For the type language, we have:

```
ty ::= T | t -> t
where T is some set of atoms
```

This means a type is either some symbolic constant, like our proposition `A` up
there, or a function from a type to a type. Or you can think of it like an
implication from a type to a type. They are the same.

For the expression language, we have:

```
expr ::= x | (lambda (x : ty) expr) | (expr expr)
```

This means an expression is either a variable name, or a lambda with a
type-annotated parameter, or a function application.

Let's implement these types.

I tried to model this in both Ruby and Python first but found that I really
missed my OCaml ADTs and the brevity with which I could encode types and
pattern matching. Feel free to translate along if you like.

```ocaml
type ty =
  | Prop of int
  | Imp of ty * ty

type expr =
  | Var of string
  | Lam of string * ty * expr
  | App of expr * expr
```

I also chose to call the constructors `Prop` and `Imp` because the goal is to
do some proof checking. And I made `Prop` take an int because it would be less
keyboarding than typing a string. But I made `Var` take a string so I wouldn't
accidentally confuse the two. It's not that important.

Since we have variables, we should also have variable type environments
(contexts). This gives the names meaning. We will store the environments in an
[association list](https://en.wikipedia.org/wiki/Association_list). This is
equivalent to storing them in, say, a hash table, but instead uses a linked
list of pairs. OCaml makes it very convenient to work with.

```ocaml
type ctx = (string * ty) list
```

Note that this linked list is immutable and we're going to be making a lot of
partial copies of it and prepending to the front a lot. Whenever I say "modify
the environment" or "add to the environment", I mean "make a new copy with the
change done on that copy".

The last thing we do (really!) is to write a function to check the the proof. I
called mine `infer` because it's inferring the type of the given expression.

```ocaml
let rec infer (ctx : ctx) (e : expr) : ty = ...
```

In order to check the types, we have to go see how the STLC is even defined.
What are its mathematical rules? We will use these rules to fill in the pattern
matching over the `expr` type to tell us how we handle each case of `Var`,
`Lam`, and `App`. With any luck, they should map pretty neatly to OCaml code.
Back to Wikipedia...

...okay. Typing rules. Lots of Greek letters. We'll look at rules 1, 3, and 4
since we are not implementing constants.

The way you read these things is that you have a certain set of givens above
the horizontal line and then from those you can conclude the things below the
horizontal line.

Let's look at the first one:

<style>
  .rule {
    display: inline-flex;
    align-items: center;
    gap: 0.75rem;
    font-family: "STIX Two Math", "Latin Modern Math", "Cambria Math", "Times New Roman", serif;
    font-size: 1.2rem;
    margin: 1rem;
  }
  .rule var {
    font-style: italic;
    padding-right: 0.05em;
  }
  .inference {
    display: inline-grid;
    justify-items: center; /* Centers the narrower row */
  }
  .premises {
    display: flex;
    gap: 1.5rem;
    padding: 0 0.4rem 0.25rem;
  }
  /* Replaces border-bottom/border-top and always spans 100% of the widest row */
  .bar {
    width: 100%;
    height: 1.5px;
    background-color: currentColor;
  }
  .conclusion {
    padding: 0.25rem 0.4rem 0;
  }
  .rule-name {
    font-variant: small-caps;
    font-size: 0.95rem;
  }
</style>

<div class="rule">
  <div class="inference">
    <div class="premises">
      <span>x: &sigma; &isin; &Gamma;</span>
    </div>
    <div class="bar"></div>
    <div class="conclusion">
      &Gamma; &vdash; x: &sigma;
    </div>
  </div>
  <span class="rule-name">(1)</span>
</div>

In math-speak, the rule reads "if the pair (x, &sigma;) can be found in the
context &Gamma;, then we can conclude that under &Gamma;, x has type &sigma;".
This is an association list lookup. It means that the result of inferring the
type of `infer [(Var "x", some_type)] (Var "x")` is `some_type`. Let's fill it
in.

The implied "else" (if it was *not* found) is that it's either in another rule
or the program is invalid, potentially suggesting we raise an exception.
Typically the rules only prescribe behavior for valid inputs.

```ocaml
let rec infer (ctx : ctx) (e : expr) : ty =
  match e with
  | Var name -> List.assoc name ctx
```

Not so bad! I made it a little nicer on my end with a custom exception but
that's not necessary:

```ocaml
exception Inference_error of string

let ctx_get ctx name =
  match List.assoc_opt name ctx with
  | Some ty -> ty
  | None -> raise (Inference_error ("Unbound name " ^ name))

let rec infer (ctx : ctx) (e : expr) : ty =
  match e with
  | Var name -> ctx_get ctx name
```

Onto the next rule. This one, number 3, is for typing lambda expressions.

<div class="rule">
  <div class="inference">
    <div class="premises">
      <span>&Gamma;, x: &sigma; &vdash; e: &tau;</span>
    </div>
    <div class="bar"></div>
    <div class="conclusion">
      <span>&Gamma; &vdash; (&lambda;x: &sigma;.e): (&sigma;&rarr;&tau;)</span>
    </div>
  </div>
  <span class="rule-name">(3)</span>
</div>

It reads "if we know, using a context &Gamma; with the pair (x, &sigma;) added
to it, that an expression e has type &tau;, then `(lambda (x : σ) e)`
has type &sigma;&rarr;&tau;". Sort of defining the type of the lambda
expression from the inside-out.

It's a mouthful but it's saying that we need to bind the parameter name to the
given parameter type and use that to evaluate the lambda body's type. Then we
can use that to construct our new implication type.

```ocaml
let rec infer (ctx : ctx) (e : expr) : ty =
  match e with
  (* ... *)
  | Lam (param, ty, body) ->
    Imp(ty, infer (ctx_bind ctx param ty) body)
```

Now onto the last rule. This is about typing function application.

<div class="rule">
  <div class="inference">
    <div class="premises">
      <span>&Gamma; &vdash; e<sub>1</sub> : &sigma;&rarr;&tau;</span>
      <span>&Gamma; &vdash; e<sub>2</sub> : &sigma;</span>
    </div>
    <div class="bar"></div>
    <div class="conclusion">
      &Gamma; &vdash; e<sub>1</sub> e<sub>2</sub> : &tau;
    </div>
  </div>
  <span class="rule-name">(4)</span>
</div>

On the top, we have two premises and we need them both to hold if we want to
conclude the thing on the bottom:

1. If e1 has type &sigma;&rarr;&tau;
2. and e2 has type &sigma;

then we can conclude that the type of e1 applied to e2---`(e1 e2)`---is &tau;.

The kind of subtle implicit thing in these kinds of rules is that because we
are using the same name &sigma; to talk about both (part of) e1's type and also
e2's type, that part *must match*. We have to check that the type of e2 is the
same as the the parameter type of e1.

```ocaml
let rec infer (ctx : ctx) (e : expr) : ty =
  match e with
  (* ... *)
  | App (f, arg) ->
      let (param_ty, body_ty) = (match (infer ctx f) with
        | Imp (l, r) -> (l, r)
        | _ -> raise (Inference_error "Cannot call non-function")
      ) in
      let arg_ty = infer ctx arg in
      if arg_ty <> param_ty then
        raise (Inference_error "Type error in function application")
      else
        body_ty
```

And that is, perhaps somewhat confusingly, it. We have built a proof checker.
Let's check some proofs.

## Check yourself

Well, we can start off by proving that theorem from the beginning of the post!
Since we can handle propositions and implications, we can do it.

We start off kind of similarly to Lean by introducing our theorem signature.
First we come up with some distinct props `a`, `b`, and `c`. Then we come up
with our expected type, an ADT encoding of `(A -> B) -> (B -> C) -> (A -> C)`.
It's all nested because there are invisible parentheses[^river-stlc] around the
implication. So it's really `(A -> B) -> ((B -> C) -> (A -> C))`.

[^river-stlc]: Fun fact: when I made my first friend named River at [Recurse
    Center]({{ site.rc_scout }}), he was working on a STLC implementation. Not
    only that but he was also working on an STLC [pretty
    printer](https://k-monk.org/blog/minimal-parenthesization-of-lambda-terms/)!
    Wow.

Then you fill in your proof/function. We can pretty much just copy our Lean
implementation into STLC in our little ADT. Our syntax requires manually
annotating lambda parameter types, so we also add those (the `Imp (a, b)`,
etc).

Then we check that the actual type matched the expected type. If it did, we
proved it!

```ocaml
let () =
    let a = Prop 0 in
    let b = Prop 1 in
    let c = Prop 2 in
    let expected = (Imp (Imp (a, b), Imp (Imp (b, c), Imp (a, c)))) in

    let actual = infer []
      (Lam ("ab", (Imp (a, b)),
       Lam ("bc", (Imp (b, c)),
       Lam ("ha", a,
         (App ((Var "bc"), (App (Var "ab", Var "ha"))))
         )))) in

    assert (actual = expected)
;;
```

Very nice. But that's kind of all you can prove with this little infrastructure.
Like I said, rocks.

I was kind of expecting that we would be able to do some wizardry and conjure
meaning from lots of nested lambdas or something but I think we really do need
more primitive types and expressions to do that. Primitives such as
product/pair/conjunction/And and sum/either/disjunction/Or.

Before we do that, though, let's see if we can get a feel for this "tactics"
thing. Perhaps we can recreate something that looks like the first Lean
snippet in our "mini STLC".

## Tactics

Here's the Lean proof from the start of the article again, as a refresher.
We're going to try and build something like it in OCaml as an embedded
domain-specific language (DSL).

```lean
theorem imp_trans0 (A B C : Prop) : (A -> B) -> (B -> C) -> (A -> C) := by
  intro ab
  intro bc
  intro ha
  apply bc
  apply ab
  exact ha
```

Instead of building a `fun`/lambda in one go like we did in both Lean and
OCaml, the idea is to have some "mutable" proof state that each tactic reads
and writes. I put mutable in quotes because we're going to do it
functional-style, where instead each tactic gets an input state as a parameter
and then returns a new state.

The end goal is to be able to do this:

```ocaml
let () =
  let a = Prop 0 in
  let b = Prop 1 in
  let c = Prop 2 in
  let _ =
    theorem (Imp (Imp (a, b), Imp (Imp (b, c), Imp (a, c))))
    |> intro "ab"
    |> intro "bc"
    |> intro "ha"
    |> apply "bc"
    |> apply "ab"
    |> exact "ha"
    |> qed
  in
  ()
;;
```

Where the `|>` is a pipe, so this is successive function application. We start
from some start state, we create a new state with every tactic, and then we
have a `qed` function ensure that we're at the right end state---that we have
constructed an expression with the expected type.

We need to model all of this new interactive stuff atop our existing STLC
machinery. We need a way to model the current state of the proof.

Our proof state will consist of a couple things:

* The top-level target goal. In above example, this is the proof of
  transitivity.
* The current status of the proof. Is it still being worked on? Or is it done?
  * If it's done, then it contains the proof
  * If it's not done, it contains our working
    * Type context
    * Target type
    * An OCaml function---a thunk---that builds the proof so far

We have this thunk thing because we are no longer building our proof
inside-out. Instead, we're going to have to manage some kind of stack. This
will become a little clearer as we look at tactics.

```ocaml
type status =
  | Open   of (ctx * ty) * (expr -> status)
  | Closed of expr

type proof_state = ty * status
```

The first thing we'll do is figure out what our start state looks like. What
should `theorem` return? Well, we don't have any names bound yet, so an empty
context. We know our top-level target. We haven't proven anything. And we have
no proof so far.

```ocaml
let theorem (target : ty) : proof_state =
  (target, Open (([], target), fun proof -> Closed proof))
```

The "id" function is the "bottom" of the stack; there is nothing more to call.
It's a kind of "return".

The next thing we have to figure out is what `intro` means. We can look at
[the
docs](https://lean-lang.org/doc/reference/latest/Tactic-Proofs/Tactic-Reference/#intro)
but I think [the
tutorial](https://lean-lang.org/theorem_proving_in_lean4/Tactics/#basic-tactic)
phrases it better:

> As the `apply` tactic is a command for constructing function applications
> interactively, the `intro` tactic is a command for constructing function
> abstractions interactively (i.e., terms of the form `fun x => e`).

So: `intro name` makes new `fun`/`Lam`. It looks at the current goal, which must
be an implication (say, `P -> Q`), and creates an lambda with a parameter named
`name` with type `P`. Then it *modifies the proof state*: since we now have a
function that takes a `P`, we need to ensure that the return type of the lambda
is `Q`.

In steps:

1. Unpack the implication `p -> q` into `p` and `q`
1. Bind `name : p` in a new context
1. Push the partially constructed `Lam` onto the stack as a continuation; we
   don't have a body yet.
1. Return a new proof state with the top-level theorem, the new context (we're
   going inside the lambda body with `name` now visible), the new goal of `q`,
   and the new proof stack/continuation

```ocaml
let intro (name : string) ((theorem_ty, status) : proof_state) : proof_state =
  match status with
  | Open ((ctx, Imp (p, q)), build) ->
      let new_ctx = ctx_bind ctx name p in
      let new_build = fun body -> build (Lam (name, p, body)) in
      (theorem_ty, Open ((new_ctx, q), new_build))
```

There are some unhandled cases (what if we call `intro` with a finished proof?
error. what if we call `intro` on a non-`Imp`? you guessed it, also error) but
otherwise that's really it. We can leave the error cases unhandled and have
OCaml raise `Match_failed` for us or we can make a nice `Proof_error` exception
and handle it more nicely. Your call.

```ocaml
exception Proof_error of string

let intro (name : string) ((theorem_ty, status) : proof_state) : proof_state =
  match status with
  | Closed _ -> raise (Proof_error "No open goals left")
  | Open ((ctx, Imp (p, q)), build) ->
      let new_ctx = ctx_bind ctx name p in
      let new_build = fun body -> build (Lam (name, p, body)) in
      (theorem_ty, Open ((new_ctx, q), new_build))
  | Open ((_, target), _) ->
      raise (Proof_error ("intro requires implication, got " ^ string_of_ty target))
```

This is great. Now we can get halfway through the proof! I'll manually sketch
the states for the first three intros.

```ocaml
(* (ctx, target, thunk) *)
([], (Imp (Imp (a, b), Imp (Imp (b, c), Imp (a, c)))), fun x -> x *)
(* intro "ab" *)
([("ab", Imp(a, b))], Imp (Imp (b, c), Imp (a, c)),
 fun body0 ->
    (fun x -> x) (Lam ("ab", Imp(a, b), body0))) *)
(* intro "bc" *)
([("bc", Imp(b, c)); ("ab", Imp(a, b))], Imp (a, c),
  fun body1 ->
    (fun body0 ->
       (fun x -> x) (Lam ("ab", Imp(a, b), body0)))
    (Lam ("bc", Imp (b, c), body1)))
(* intro "ha" *)
([("ha", a); ("bc", Imp(b, c)); ("ab", Imp(a, b))], c,
  fun body2 ->
    (fun body1 ->
      (fun body0 ->
         (fun x -> x) (Lam ("ab", Imp(a, b), body0)))
      (Lam ("bc", Imp (b, c), body1)))
    (Lam ("ha", a, body2)))
```

So now we have a context with `a`, `bc`, and `ab` in it; a target type of `c`;
and a stack of OCaml functions/continuations to construct `Lam`s.

We need to think about what `apply` means now. Per the docs:

> The `apply` tactic applies an expression, viewed as denoting a function with
> zero or more arguments. It unifies the conclusion with the expression in the
> current goal [...]

In our little DSL we're only allowing bare strings, which means we're treating
the name being applied as a `Var` expression, which means we're going to look
up what that name corresponds to in our environment.

This expression is presumed to have a type `Imp` *and have a body/conclusion
type that matches the current target type in the proof state*. That's the bit
about unification.

In our current proof, the next step is to `apply bc`. Since `bc` has type `B ->
C` and our current target type is `C`, we match the preconditions. Nice. This
means that we have a way of constructing `C` somehow, we just need to find
ourselves a `B`.

So we set the new current target type to `B` and push the function application
onto the stack.

```ocaml
let apply (name : string) ((theorem_ty, status) : proof_state) : proof_state =
  match status with
  | Open ((ctx, target), build) ->
      (match ctx_get ctx name with
       | Imp (p, q) when q = target ->
           let new_build = fun arg -> build (App (Var name, arg)) in
           (theorem_ty, Open ((ctx, p), new_build))
      )
```

This makes our new states:

```ocaml
(* apply "bc" *)
([("ha", a); ("bc", Imp(b, c)); ("ab", Imp(a, b))], b,
  fun arg0 ->
    (fun body2 ->
      (fun body1 ->
        (fun body0 ->
           (fun x -> x) (Lam ("ab", Imp(a, b), body0)))
        (Lam ("bc", Imp (b, c), body1)))
      (Lam ("ha", a, body2)))
    (App (Var "bc", arg0)))
(* apply "ab" *)
([("ha", a); ("bc", Imp(b, c)); ("ab", Imp(a, b))], a,
  fun arg1 ->
    (fun arg0 ->
      (fun body2 ->
        (fun body1 ->
          (fun body0 ->
             (fun x -> x) (Lam ("ab", Imp(a, b), body0)))
          (Lam ("bc", Imp (b, c), body1)))
        (Lam ("ha", a, body2)))
      (App (Var "bc", arg0)))
    (App (Var "ab", arg1)))
```

Now, what do we do when our current goal is `a` but we don't have a lambda to
produce `a`? Well, the good news is that we have in our context a name `"ha"`
that has type `a`. In order to use that, we need a new tactic, named `exact`.
Per the docs:

> The `exact` command is just a variant of `apply` which signals that the
> expression given should fill the goal exactly.

We continue to not do the most general possible thing that Lean supports---we
only support names in both `apply` and `exact`---so we'll just do it manually.
That's fine.

We once more look up the given name in the context and check that the type
matches the target. If it does, great! That means we have a name that completes
our proof. There's no more to construct.

In that case, we (finally) call the `build` function with the passed in name
variable, using the stack of lambdas to construct the proof expression
inside-out.

```ocaml
let exact (name : string) ((theorem_ty, status) : proof_state) : proof_state =
  match status with
  | Open ((ctx, target), build) ->
      let actual = ctx_get ctx name in
      if actual <> target then
        raise (Proof_error ("Type mismatch in exact: expected " ^ string_of_ty target ^ " but got " ^ string_of_ty actual));
      (theorem_ty, build (Var name))
```

It's a little trippy because we have left tail recursive thing going on where
in our example we pass `Var "ha"` to the builder, which threads the `App (Var
"ab", Var "ha")` into `arg0`, which ... all the way down to substituting
`body0`. If you don't like this recursive stuff you can also have it build a
list of thunks that you then `List.fold_left` over to build the final proof.

Now there is one last step, which is to verify our final built proof. This
means calling our trusted type inference fucntion on the tactic-constructed
proof and checking it against the top-level goal. If they have the same time,
we have a valid proof!

```ocaml
let qed ((theorem_ty, status) : proof_state) : expr =
  match status with
  | Closed proof ->
      let actual = infer [] proof in
      if actual <> theorem_ty then
        raise (Proof_error ("Expected proof of " ^ string_of_ty theorem_ty ^ " but got " ^ string_of_ty actual));
      print_endline ("Proved " ^ string_of_ty theorem_ty ^ ".");
      proof
```

Now, this is a functional approximation of how Lean actually works. Instead of
doing this nested lambda continuation passing style thing that relies on the
host call stack to thunk in data later, Lean uses an explicit variable table
and mutation. Feel free to do that as an exercise. Use `mutable`/`ref`.

One more thing is still bothering me, though. We have managed to replicate one
very small part of Lean. It seems to work the same as Lean for this use case.
But is our checker correct?

## Who checks the checker

There's at least three things I want to talk about here:

1. Is our proof checker a sound implementation of the type theory?
2. Is the type theory itself sound?
3. What about the tactics?

**First,** I dunno! I mean, probably. There's a reason why SML and OCaml and
Haskell all look the way they do. I distinctly remember in our undergrad
programming languages course having this feeling that implementing the Lisp
interpreter or the type inference algorithm or whatever it was just being a
direct translation of the typing rules.

But we don't have any guarantee of that. We can write tests (and I did), but
we are also writing the tests, so there's no guarantee the tests themselves are
correct. They do a fine job of making sure the checker behaves consistently
over time as it is modified, though.

Also, as our guy Dijkstra said,

> Program testing can be used to show the presence of bugs, but never to show
> their absence!

This motivates comparing our checker to other implementations of the same
logic, or property based tests, or fuzzing, or something like that. A bigger
system, anyway; there's not much we can do with our current tiny STLC.

**Second,** it can be difficult to tell when you break the theory itself.
Innocent-seeming features such as recursion, which are everpresent in
functional language land, can break your theory. For example, David Chiang says
in his [PL class notes](https://academicweb.nd.edu/~dchiang/teaching/pl/2025/stlc.html):

> No fixed-point combinator can be defined in the simply-typed lambda calculus
> (because the fixed-point combinator could be used to write a non-halting
> term, and that would contradict normalization).

Bummer. There are ways around it---otherwise how would something like Lean
exist?---the point I am trying to make is that adding a little feature
inadvertently could turn your system into a logical house of cards.

**Third,** what if tactics break your proof checker? Isn't that a huge problem?
I'm going to claim no, at least not in a way that matters.

Assuming that the core bit of your checker is intact---that your type system is
fine and your implementation of it is correct---then the tactics can only
generate code (proofs). They are not going to change how the proofs are
accepted or rejected by your existing system. This is why people treat them as
external to the trusted core.

Now, they could be *annoying*, like having subtle bugs that invisibly generate
different programs than you were expecting. But as long as you have your
theorem, they won't affect the checker's ability to verify the generated thing
against that theorem.

## Wrapping up

This has been fun. For me at least. I learned a lot. I hope you did too.

Perhaps next time we will add some more interesting features (like and/or,
mentioned above) to our proof checker. Or we will expand our tactics engine to
use metavariables. Or something else entirely!

It could be fun to re-implement this in JS so we have a nice graphical
interactive front-end like the Lean website.

Check out [the code](https://gist.github.com/tekknolagi/b6295b1a761e2a18bd64c1427e346e52).

### Thank you

Thank you to Chris Gregory for copious notes on drafts of this blog post.

### Assorted links

https://en.wikipedia.org/wiki/Lambda_cube

https://federicocarrone.com/series/theorem-proving/building-a-tiny-theorem-prover-in-python/

https://github.com/andrejbauer/minilcf

https://augustss.blogspot.com/2007/10/simpler-easier-in-recent-paper-simply.html

https://www.cs.princeton.edu/~appel/papers/flit.pdf

https://github.com/Paper-Proof/paperproof

https://blog.lambdaclass.com/the-hitchhikers-guide-to-reading-lean-4-theorems/
