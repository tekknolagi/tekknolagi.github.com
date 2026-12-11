---
title: Looking at IR is good, actually
author: [Hartley McGuire, Max Bernstein]
published: true
# Add custom words for spell checker to ignore on the line below
# cspell:words ZJIT ZJIT's computahh insns putobject spritely cfunc Qundef Qtrue Qfalse RBOOL RBIMPL UNREDEFINED FLONUM immediates metaprogrammer metajit fixnums comptime callsite BLOCKARG sendish introspectable elidable patchpoints iongraph effectful iseq snum
---

Pencils up!

We were looking at some squirrelly code in our moribund Ruby monolith when we
noticed a PR that added some code that looked like this:

```ruby
def do_a_thing(x)
  if true.equal?(x)
    do_something
  else
    do_something_else_idk
  end
end
```

Now, `true.equal?(x)` is not normally considered idiomatic Ruby code. People
typically do `if x`, or `if true == x` if they really care that the thing is
`true` and not some other truthy object.

This kicked off a discussion on the Ruby and Rails chat about how we shouldn't
really be writing `true.equal?(x)`, and, furthermore, it's *obviously* slower than either `if x`
or `if true == x`, right?

Having become acquainted with [John Hawthorn][]'s [IPS][] gem, Max decided to
benchmark and let the [computahh][] figure it out across the interpreter, YJIT,
and ZJIT.

[John Hawthorn]: https://railsatscale.com/authors/john-hawthorn/
[IPS]: https://github.com/jhawthorn/ips
[computahh]: https://www.youtube.com/watch?v=fb-F5TxKwUI

Interpreter:

```
Calculating -------------------------------------
true.equal?(value) [interp, true]     34.237M (± 2.5%) i/s   (29.21 ns/i) -    174.123M in   5.085763s
     true == value [interp, true]     37.632M (± 1.9%) i/s   (26.57 ns/i) -    190.309M in   5.057163s
          if value [interp, true]     46.942M (± 2.2%) i/s   (21.30 ns/i) -    237.129M in   5.051493s

Comparison:
          if value [interp, true]: 46942410.1 i/s
     true == value [interp, true]: 37631553.5 i/s - 1.25x  slower
true.equal?(value) [interp, true]: 34237326.4 i/s - 1.37x  slower
```

YJIT:

```
Calculating -------------------------------------
true.equal?(value) [yjit, true]    859.468M (± 2.9%) i/s    (1.16 ns/i) -      4.299B in   5.002121s
     true == value [yjit, true]    391.836M (± 0.9%) i/s    (2.55 ns/i) -      1.963B in   5.009499s
          if value [yjit, true]      1.032B (± 2.0%) i/s    (0.97 ns/i) -      5.159B in   4.999870s

Comparison:
          if value [yjit, true]: 1031764896.9 i/s
true.equal?(value) [yjit, true]: 859468417.5 i/s - 1.20x  slower
     true == value [yjit, true]: 391836437.1 i/s - 2.63x  slower
```

ZJIT:

```
Calculating -------------------------------------
true.equal?(value) [zjit, true]    836.710M (± 4.8%) i/s    (1.20 ns/i) -      4.185B in   5.001430s
     true == value [zjit, true]    971.149M (± 4.0%) i/s    (1.03 ns/i) -      4.858B in   5.002704s
          if value [zjit, true]      1.001B (± 3.5%) i/s    (1.00 ns/i) -      5.007B in   5.001521s

Comparison:
          if value [zjit, true]: 1001051448.1 i/s
     true == value [zjit, true]: 971148753.0 i/s - same-ish: difference falls within error
true.equal?(value) [zjit, true]: 836709806.0 i/s - 1.20x  slower
```

There are up to three surprising things in here, depending on your level of
familiarity with the CRuby VM's internals.

**First,** that on the interpreter, `true == value` is faster than
`true.equal?(value)`! That's weird. Depending on how much you know about Ruby
semantics, you might know that `equal?` is meant to be a "pointer
check"---comparing object identity---whereas `==` is meant to be the more
overridable deep-equality operation. And both are normal methods.
And deep equality should be slower than checking two pointers.

Let's look to the bytecode for clues. Here is some Ruby code for two methods,
`eq` and `dot_equal_p`, which use `==` and `equal?`, respectively.

```ruby
def eq(x) = true == x

def dot_equal_p(x) = true.equal?(x)
```

And here is the interpreter's bytecode for the two methods:

{% highlight text mark_lines="9 17" %}
$ ruby --dump=insns ~/tmp/eq.rb
... skipping the main method ...

== disasm: #<ISeq:eq@/Users/emacs/tmp/eq.rb:1 (1,0)-(1,21)>
local table (size: 1, argc: 1 [opts: 0, rest: -1, post: 0, block: -1, kw: -1@-1, kwrest: -1])
[ 1] x@0<Arg>
0000 putobject                              true                      (   1)[Ca]
0002 getlocal_WC_0                          x@0
0004 opt_eq                                 <calldata!mid:==, argc:1, ARGS_SIMPLE>[CcCr]
0006 leave                                  [Re]

== disasm: #<ISeq:dot_equal_p@/Users/emacs/tmp/eq.rb:3 (3,0)-(3,35)>
local table (size: 1, argc: 1 [opts: 0, rest: -1, post: 0, block: -1, kw: -1@-1, kwrest: -1])
[ 1] x@0<Arg>
0000 putobject                              true                      (   3)[Ca]
0002 getlocal_WC_0                          x@0
0004 opt_send_without_block                 <calldata!mid:equal?, argc:1, ARGS_SIMPLE>
0006 leave                                  [Re]
$
{% endhighlight %}

There's a bunch of metadata we don't care about right now but the operative
difference is that `eq` has this `opt_eq` opcode[^opt-eq-history] whereas
`dot_equal_p` has `opt_send_without_block`.

[^opt-eq-history]: This brings us back to the year of Matz 2006, in Ruby 1.9,
    when Koichi Sasada merged
    [YARV](https://dl.acm.org/doi/pdf/10.1145/1094855.1094912) (PDF), the new
    and spritely bytecode interpreter, replacing the existing tree-walking AST
    interpreter.

As discussed in the [first ZJIT post][], these special interpreter opcodes come
with a fast path that does not push a method call frame. In the case of
[`opt_eq`](https://github.com/ruby/ruby/blob/1d66e68010eb8cc3db5f724cb035f6d111d8171a/insns.def#L1479),
it returns `true` or `false` pretty quickly via a circuitous path of C function
calls and then continues on to the next opcode.

If it *doesn't* manage to execute its fast path, it is equivalent to trying
again/re-dispatching as if the opcode were actually `opt_send_without_block`
(`CALL_SIMPLE_METHOD`).

[first ZJIT post]: /blog/merge-zjit/#yarv

```c
/* optimized X==Y. */
DEFINE_INSN
opt_eq
(CALL_DATA cd)
(VALUE recv, VALUE obj)
(VALUE val)
// attr bool zjit_profile = true;
{
    val = opt_equality(GET_CFP(), recv, obj, cd);

    if (UNDEF_P(val)) {
        CALL_SIMPLE_METHOD();
    }
}
```

<!--

```c
static VALUE
opt_equality(struct rb_control_frame_struct *reg_cfp, VALUE recv, VALUE obj, CALL_DATA cd)
{
    VM_ASSERT(reg_cfp != NULL);

    VALUE val = opt_equality_specialized(recv, obj);
    if (!UNDEF_P(val)) return val;

    if (!vm_method_cfunc_is(reg_cfp, cd, recv, rb_obj_equal)) {
        return Qundef;
    }
    else {
        return RBOOL(recv == obj);
    }
}
```

```c
static inline VALUE
opt_equality_specialized(VALUE recv, VALUE obj)
{
    if (recv == obj) {
        if (OP_UNREDEFINED_P(EQ, ANY)) {
            // Two identical immediate VALUE are always equal
            if (SPECIAL_CONST_P(recv)) {
                return Qtrue;
            }
            return Qundef;
        }
        return Qundef;
    }

    return opt_equality_specialized_miss(recv, obj);
}
```

```c
static inline VALUE
opt_equality_specialized_miss(VALUE recv, VALUE obj)
{
    RBIMPL_ASSERT_OR_ASSUME(recv != obj);
    if (BASIC_OP_UNREDEFINED_P(BOP_EQ, ANY_REDEFINED_OP_FLAG)) {
        if (recv == Qfalse) return Qfalse;
        if (IMMEDIATE_P(recv)) {
            // Numeric immediates can be equal to different VALUE via coercion.
            if (FIXNUM_P(recv)) {
                if (!SPECIAL_CONST_P(obj) || FLONUM_P(obj)) return Qundef;
            }
            else if (FLONUM_P(recv)) {
                if (!SPECIAL_CONST_P(obj) || FIXNUM_P(obj)) return Qundef;

            }
            return Qfalse;
        }
        // ...
    }
    return Qundef;
}
```
-->

This is in contrast to `equal?`, which has no such fast path in the
interpreter (it's much less common to see in Ruby code), and therefore pushes a
full method frame. So that's the explanation for surprising thing number one:
`==` is faster than `.equal?` in the interpreter for a lot of common objects
such as booleans, numbers, strings, and symbols.

The Ruby team more or less expected this one.

**Second,** you may notice that the exact opposite thing is true under YJIT:
`true == value` is *much slower* than `true.equal?(value)`. Much much slower
than it should be.

We say "should be" because the two methods are, unless some enterprising
metaprogrammer decides otherwise, defined to do literally the exact same thing.
If we take a look at the origin of these classes and methods in
[`object.c`](https://github.com/ruby/ruby/blob/47ae40a2c40bc933fcccd2cd4b2bd3c9a7423ef8/object.c#L4427),
we will see that both `BasicObject#==` and `BasicObject#equal?` are defined to be
`rb_obj_equal`. Same for `TrueClass`. And `rb_obj_equal` is that aforementioned
pointer equality check.

```c
// BasicObject methods
rb_define_method(rb_cBasicObject, "==", rb_obj_equal, 1);
rb_define_method(rb_cBasicObject, "equal?", rb_obj_equal, 1);

// Nothing consequential happens on the interstitial Object class

// TrueClass methods:
// * override #== but with the same function pointer
// * inherit (via Object) #equal?
rb_define_method(rb_cTrueClass, "==", rb_obj_equal, 1);

// ...

VALUE
rb_obj_equal(VALUE obj1, VALUE obj2)
{
    return RBOOL(obj1 == obj2);
}
```

But YJIT doesn't generate code based on the literal C implementation of a
method: YJIT, like almost all other JIT compilers[^metajit], is a *second
implementation* of the original semantics. So let us go look at the YJIT
implementation of these semantics.

[^metajit]: There is a lovely body of meta-compiler research that allows the
    implementor to write out the semantics once and have it twisted and
    optimized multiple different ways, but we have not yet arrived at that
    future in CRuby or most other projects.

Since the primary way to call an `==` method[^ugh-send] is via `a == b`, from
which (as we saw previously) the bytecode compiler generates the `opt_eq` opcode,
we should also go look at how YJIT implements `opt_eq`.

[^ugh-send]: You can also do silly things like `a.send(:==, b)` and
    `a.public_send(:==, b)`, but we [really don't recommend it if you a-priori
    know the method name](/blog/rails-is-a-jit-compiler/).

Behold,
[`gen_opt_eq`](https://github.com/ruby/ruby/blob/2dbfd76babfd5121c814f756d394ac561835051d/yjit/src/codegen.rs#L3814).
Much like its interpreter counterpart, it has a special fast-path and a
fallback to a slower path.

```rust
fn gen_opt_eq(
    jit: &mut JITState,
    asm: &mut Assembler,
) -> Option<CodegenStatus> {
    let specialized = match gen_equality_specialized(jit, asm, true) {
        Some(specialized) => specialized,
        None => // ...
    };

    if specialized {
        jump_to_next_insn(jit, asm)
    } else {
        gen_opt_send_without_block(jit, asm)
    }
}
```

If we then go look at
[`gen_equality_specialized`](https://github.com/ruby/ruby/blob/2dbfd76babfd5121c814f756d394ac561835051d/yjit/src/codegen.rs#L3706),
we can see that it has two compile-time fast paths: comparing two fixnums and
comparing two strings. Everything else falls back (returns `false`) to
`gen_opt_send_without_block`.

```rust
fn gen_equality_specialized(
    jit: &mut JITState,
    asm: &mut Assembler,
    gen_eq: bool,
) -> Option<bool> {
    let a_opnd = asm.stack_opnd(1);
    let b_opnd = asm.stack_opnd(0);

    let two_fixnums = match asm.ctx.two_fixnums_on_stack(jit) {
        Some(two_fixnums) => two_fixnums,
        None => return None,
    };

    if two_fixnums {
        // ...
    }

    if !jit.at_compile_target() {
        return None;
    }
    let comptime_a = jit.peek_at_stack(&asm.ctx, 1);
    let comptime_b = jit.peek_at_stack(&asm.ctx, 0);

    if unsafe { comptime_a.class_of() == rb_cString && comptime_b.class_of() == rb_cString } {
        // ...
    } else {
        Some(false)
    }
}
```

So we then go look at
[`gen_opt_send_without_block`](https://github.com/ruby/ruby/blob/bb418d10b9277579ff1675fee292c192f76968e3/yjit/src/codegen.rs#L9671),
which, as you might imagine, implements the `opt_send_without_block` opcode.
This one is mostly a wrapper that also supports doing a fully dynamic method
invocation in rare cases:

```rust
fn gen_opt_send_without_block(
    jit: &mut JITState,
    asm: &mut Assembler,
) -> Option<CodegenStatus> {
    // Generate specialized code if possible
    let cd = jit.get_arg(0).as_ptr();
    if let Some(status) = perf_call! { gen_send_general(jit, asm, cd, None) } {
        return Some(status);
    }
    // ...rare dynamic method lookup fallback...
}
```

And
[`gen_send_general`](https://github.com/ruby/ruby/blob/2dbfd76babfd5121c814f756d394ac561835051d/yjit/src/codegen.rs#L9174)
is where a lot of the magic happens. This implements the full method lookup and
dispatch logic of the VM. It is a huge function that, for this blog post, we
have significantly trimmed. The important part is that it handles a bunch of
different kinds of methods (Ruby code, `attr_reader`) as well as our current
object of interest, C functions.

```rust
fn gen_send_general(
    jit: &mut JITState,
    asm: &mut Assembler,
    cd: *const rb_call_data,
    block: Option<BlockHandler>,
) -> Option<CodegenStatus> {
    // * Guard that the class has not changed
    // * Lookup the method
    // * Check method visibility (public, private, protected)
    // * Add an assumption that nobody has overridden the method
    // * If it's a C function, call gen_send_cfunc
    match def_type {
        // ...
        VM_METHOD_TYPE_CFUNC => {
            return perf_call! { gen_send_cfunc(
                jit,
                asm,
                ci,
                cme,
                block,
                Some(comptime_recv_klass),
                flags,
                argc,
            ) };
        }
        // ...
    }
}
```

Finally,
[`gen_send_cfunc`](https://github.com/ruby/ruby/blob/2dbfd76babfd5121c814f756d394ac561835051d/yjit/src/codegen.rs#L6918)
looks up and executes specialized code generation fast paths, which we will talk
about in a moment.

```rust
fn gen_send_cfunc(
// ...
) -> Option<CodegenStatus> {
    // ...do a bunch of argument processing...
    // Delegate to codegen for C methods if we have it and the callsite is simple enough.
    if kw_arg.is_null() &&
            !kw_splat &&
            flags & VM_CALL_OPT_SEND == 0 &&
            flags & VM_CALL_ARGS_SPLAT == 0 &&
            flags & VM_CALL_ARGS_BLOCKARG == 0 &&
            (cfunc_argc == -1 || argc == cfunc_argc) {
        let expected_stack_after = asm.ctx.get_stack_size() as i32 - argc;
        if let Some(known_cfunc_codegen) = lookup_cfunc_codegen(unsafe { (*cme).def }) {
            // We don't push a frame for specialized cfunc codegen, so the generated code must be leaf.
            // However, the interpreter doesn't push a frame on opt_* instruction either, so we allow
            // non-sendish instructions to break this rule as an exception.
            let cfunc_codegen = if jit.is_sendish() {
                asm.with_leaf_ccall(|asm|
                    perf_call!("gen_send_cfunc: ", known_cfunc_codegen(jit, asm, ci, cme, block, argc, recv_known_class))
                )
            } else {
                perf_call!("gen_send_cfunc: ", known_cfunc_codegen(jit, asm, ci, cme, block, argc, recv_known_class))
            };

            if cfunc_codegen {
                assert_eq!(expected_stack_after, asm.ctx.get_stack_size() as i32);
                gen_counter_incr(jit, asm, Counter::num_send_cfunc_inline);
                // cfunc codegen generated code. Terminate the block so
                // there isn't multiple calls in the same block.
                return jump_to_next_insn(jit, asm);
            }
        }
    }
    // ...
    // Fall back to the normal path for calling arbitrary C methods
}
```

If it didn't find such a codegen function, then it does a much slower dispatch
to the C function, including a bunch of argument marshaling logic, opening a
frame, checking for stack overflow, posting a picture of your dog on the
internet, and finally returning.

But let's hope we get one of these fast paths. What do they look like?

<!--
https://github.com/ruby/ruby/blob/2dbfd76babfd5121c814f756d394ac561835051d/yjit/src/codegen.rs#L6725
-->

In
[`yjit/src/codegen.rs`](https://github.com/ruby/ruby/blob/1d66e68010eb8cc3db5f724cb035f6d111d8171a/yjit/src/codegen.rs#L11042)
we find some very similar looking code that registers JIT code generators for
`BasicObject#==` and `BasicObject#equal?`. They have---as might be
expected---the same handler, the aptly named
[`jit_rb_obj_equal`](https://github.com/ruby/ruby/blob/2dbfd76babfd5121c814f756d394ac561835051d/yjit/src/codegen.rs#L5406).
This generates some very fast code for `BasicObject#==`, `BasicObject#equal?`,
and `TrueClass#equal?`.

```rust
reg_method_codegen(rb_cBasicObject, "==", jit_rb_obj_equal);
reg_method_codegen(rb_cBasicObject, "equal?", jit_rb_obj_equal);
// Implicitly covered, since it's inherited: TrueClass#equal?
```

But this doesn't help `TrueClass#==`, because
[`reg_method_codegen`](https://github.com/ruby/ruby/blob/992b948e258c803e61692de9f48e63e1f315ea92/yjit/src/codegen.rs#L11111)
specializes based on the *method object*, not the underlying function pointer.
As each `rb_define_method` makes its own callable method entry (CME), each CME
needs its own `reg_method_codegen` call in YJIT.

We started asking ourselves: so why is `TrueClass#==` missing from this list?
Presumably, people care about this fast path because it's implemented in the
interpreter. Or, from another angle, why does `TrueClass#==` have its own
specialized method entry in the first place? Let's `git blame` it...

*...fascinating.* On October 17, 2026 Jean opened [a
PR](https://github.com/ruby/ruby/pull/19410) that optimized how we check for
BOP redefinition in the `opt_equality` function we looked at earlier. The goal
was to use a bitmask instead of a series of different bit tests.

To get the nice bitmask, he added new BOPs for each of `TrueClass#==`,
`FalseClass#==`, and `NilClass#==`. This required[^bop-cme] adding new method
definitions for each, overriding the otherwise inherited `==` methods:

[^bop-cme]: For better or for worse, you need to define a new method in order
    to have a BOP. If you don't do this, the interpreter has a safety check
    that crashes the VM at boot.

```diff
+rb_define_method(rb_cNilClass, "==", rb_obj_equal, 1);
+rb_define_method(rb_cTrueClass, "==", rb_obj_equal, 1);
+rb_define_method(rb_cFalseClass, "==", rb_obj_equal, 1);
```

As we discussed earlier, each `rb_define_method` call, despite pointing to the
same underlying function pointer, makes a new CME... meaning YJIT no longer has
fast path coverage for these methods.

This is an *unexpectedly recent* regression! We literally found out about it
while writing this post. Thankfully the fix is one line and it fully restores
YJIT's pre-October-17 performance:

Benchmark:

```ruby
require "benchmark/ips"

mode = ENV.fetch("MODE")

value = 1
puts "=== value = #{value.inspect} [#{mode}]"
Benchmark.ips do |x|
  x.report("true.equal?(value) [#{mode}, #{value.inspect}]") do |times|
    v = value
    n = 0
    i = 0
    while i < times
      n += 1 if true.equal?(v)
      i += 1
    end
    n
  end

  x.report("true == value [#{mode}, #{value.inspect}]") do |times|
    v = value
    n = 0
    i = 0
    while i < times
      n += 1 if true == v
      i += 1
    end
    n
  end

  x.report("if value [#{mode}, #{value.inspect}]") do |times|
    v = value
    n = 0
    i = 0
    while i < times
      n += 1 if v
      i += 1
    end
    n
  end

  x.compare!
end
```

[The fix PR](https://github.com/ruby/ruby/pull/20702) is small, three new
method registrations, and it completely fixes performance. Now all three have
equivalent performance on YJIT.

<!--
Not introspectable: leads to perf difference not trackable in code change
(unlike, say, HIR opt tests....)
-->

**Third,** and finally: on ZJIT, `true.equal?(value)` is slower than `true ==
value` despite being implemented the same way. ZJIT's strategy is even simpler
than YJIT's here:

* treat all of the `opt_ABC` opcodes as normal `send`s and specialize them
  based on their eventual call targets
* specialize well-known C methods on their underlying function pointers instead
  of their CMEs

so this really surprised us.

Here's the [one
annotation](https://github.com/ruby/ruby/blob/e102bffc969300308ec7c5f52d5694cbb88e97c3/zjit/src/cruby_methods.rs#L266):

```rust
annotate!(rb_cBasicObject, "==", inline_basic_object_eq, types::BoolExact, no_gc, leaf, elidable);
```

and its [high-level intermediate representation (HIR)
handler](https://github.com/ruby/ruby/blob/e102bffc969300308ec7c5f52d5694cbb88e97c3/zjit/src/cruby_methods.rs#L1076):

```rust
fn inline_basic_object_eq(
  fun: &mut hir::Function, block: hir::BlockId, recv: hir::InsnId,
  args: &[hir::InsnId], _state: hir::InsnId) -> Option<hir::InsnId> {
    let &[other] = args else { return None; };
    let c_result = fun.push_insn(block, hir::Insn::IsBitEqual { left: recv, right: other });
    let result = fun.push_insn(block, hir::Insn::BoxBool { val: c_result });
    Some(result)
}
```

The first thing you should do when debugging ZJIT performance is to look at the
HIR, which is where all the optimization magic happens. We looked at the HIR
for both `true == value` and `true.equal?(value)`. Here's the code again, now
with some calls to warm ZJIT up:

```ruby
def eq(x) = true == x

def dot_equal_p(x) = true.equal?(x)

eq(1)
eq(1)

dot_equal_p(1)
dot_equal_p(1)
```

and here is the HIR:

{% highlight text mark_lines="41" %}
$ ~/Documents/code/ruby/build-dev/miniruby --zjit-dump-hir --zjit-call-threshold=2 ~/tmp/eq.rb
Optimized HIR:
fn eq@/Users/emacs/tmp/eq.rb:1:
bb1():
  EntryPoint interpreter
  v1:BasicObject = LoadSelf
  v2:CPtr = LoadSP
  v3:BasicObject = LoadField v2, :x@-0x20
  Jump bb3(v1, v3)
bb2():
  EntryPoint JIT(0)
  v6:BasicObject = LoadArg :self@0
  v7:BasicObject = LoadArg :x@1
  Jump bb3(v6, v7)
bb3(v9:BasicObject, v10:BasicObject):
  v14:TrueClass = Const Value(true)
  PatchPoint MethodRedefined(TrueClass@0x11aeb0c60, ==@0x8c, cme:0x11ae948f8)
  v27:CBool = IsBitEqual v14, v10
  v28:BoolExact = BoxBool v27
  CheckInterrupts
  Return v28

Optimized HIR:
fn dot_equal_p@/Users/emacs/tmp/eq.rb:3:
bb1():
  EntryPoint interpreter
  v1:BasicObject = LoadSelf
  v2:CPtr = LoadSP
  v3:BasicObject = LoadField v2, :x@-0x20
  Jump bb3(v1, v3)
bb2():
  EntryPoint JIT(0)
  v6:BasicObject = LoadArg :self@0
  v7:BasicObject = LoadArg :x@1
  Jump bb3(v6, v7)
bb3(v9:BasicObject, v10:BasicObject):
  v14:TrueClass = Const Value(true)
  PatchPoint MethodRedefined(TrueClass@0x11aeb0c60, equal?@0x10bf, cme:0x11ae92e90)
  v28:CBool = IsBitEqual v14, v10
  v29:BoolExact = BoxBool v28
  PatchPoint NoEPEscape(dot_equal_p)
  CheckInterrupts
  Return v29
$
{% endhighlight %}

You might notice that the two have nearly the same HIR: mostly wrappers around
`IsBitEqual` and `BoxBool`. The difference between the two is *very subtle*,
just a `PatchPoint NoEPEscape(dot_equal_p)`. This would not alone explain any
performance difference; patchpoints generate at most a couple of nop
instructions, which definitionally don't do anything other than take up space.

So we decided to actually look at the HIR for the benchmark code (lesson
learned: always look at the actual HIR first) before minimizing. It's a little
bigger but still manageable. Here is the new Ruby code:

```ruby
def test_eq(v)
  n = 0
  n += 1 if true == v
end

def test_equal_p(v)
  n = 0
  n += 1 if true.equal?(v)
end

test_eq(1)
test_eq(1)

test_equal_p(1)
test_equal_p(1)
```

Check out the [iongraph viewer](/assets/html/zjit_iongraph_86749.html) and flip between the
functions.

If you either pick through the HIR manually (...don't do that) or use something
like `diff`, you will notice that there are, ignoring the minute differences,
two real changes:

1. `equal?` results in a `BoxBool`, and
2. `equal?` results in that aforementioned `PatchPoint NoEPEscape`, which
   also explains the first difference[^snapshot]

[^snapshot]: In order to be able to exit from JIT code to the interpreter, we
    have these invisible Snapshot instructions that sometimes
    seemingly-magically keep instructions alive. The extra `PatchPoints
    NoEPEscape` is keeping the `v59 = BoxBool` alive.

{% highlight diff mark_lines="6" %}
-  PatchPoint MethodRedefined(TrueClass@0x104df0c00, ==@0x8c, cme:0x104dd48e8)
-  v57:CBool = IsBitEqual v21, v12
-  CondBranch v57, bb5(), bb4()
+  PatchPoint MethodRedefined(TrueClass@0x104df0c00, equal?@0x10bf, cme:0x104dd2e80)
+  v58:CBool = IsBitEqual v21, v12
+  v59:BoolExact = BoxBool v58
+  PatchPoint NoEPEscape(test_equal_p)
+  CondBranch v58, bb5(), bb4()
{% endhighlight %}

The PatchPoint is the head scratcher. We insert PatchPoints after every
potentially effectful (non-`leaf`) operation so that we can pretend local
variables are easy to compile[^paper]. We *just* explained that we treat all
these method-send-ish opcodes similarly... why should one have a PatchPoint but
not the other?

[^paper]: For more on local variable semantics in Ruby and how we optimize them
    in ZJIT, see [our 2026
    paper](https://dl.acm.org/doi/pdf/10.1145/3840562.3844969) (PDF).

The answer lies in this [innocuous-looking
line](https://github.com/ruby/ruby/blob/992b948e258c803e61692de9f48e63e1f315ea92/zjit/src/hir.rs#L11650-L11653) of code in ZJIT's HIR builder:

```rust
// Patch point right after the call rather than lazily at the next local access:
// a lazy flag needs dataflow to be correct at merge points and can emit duplicates.
if !ep_escaped && !state.locals.is_empty() && insn_idx < iseq_size
    && invalidates_locals(opcode, unsafe { pc.offset(1) }) {
    fun.gen_post_send_no_ep_escape_patch_point(block, &state, insn_idx);
}
```

We determine if a bytecode might invalidate our assumptions about local
variables using this
[`invalidates_locals`](https://github.com/ruby/ruby/blob/992b948e258c803e61692de9f48e63e1f315ea92/zjit/src/hir.rs#L9698)
function. Ignoring all of the special cases for control-flow, which functions
slightly differently in ZJIT than in the interpreter, we ultimately fall back
to querying `insn_leaf`, which is this generated function that checks... you
guessed it... the `leaf` attribute in the interpreter's opcode handler.

This is *yet another* one of those weird second (third!) implementation quirks.
The interpreter comes with a `leaf` annotation that, in debug mode, checks that
such instructions don't modify the stack pointer. In the interpreter,
`opt_send_without_block` is *not* leaf but `opt_eq` *is leaf*. Even though
`opt_eq` can ultimately dispatch to arbitrary Ruby code, it does so by
re-entering the `opt_send_without_block` handler via `CALL_SIMPLE_METHOD`:

```c
#define CALL_SIMPLE_METHOD() do { \
    rb_snum_t insn_width = attr_width_opt_send_without_block(0); \
    ADD_PC(-insn_width); \
    DISPATCH_ORIGINAL_INSN(opt_send_without_block); \
} while (0)
```

What a throwback to the beginning of the article!

However, since ZJIT implements these `opt_eq` instructions *as if they were
sends*, we have a bug: we don't insert the appropriate bookkeeping around the
optimized instructions. This leads to a very real local variable correctness
problem. Here's a small repro for that bug:

```ruby
class EvalEq
  alias == eval
  public :==
end

def test(a, b)
  y = 1
  a == b
  y
end

30.times { test(1, 1); test("", "") }
p test(EvalEq.new, "y = 2") # interpreter: 2, --zjit: 1
```

We'll fix it soon.

In any case, that extra `BoxBool` adds some extra instructions to the benchmark
and probably is the reason for the slowdown. Unfortunately, we will have to
slow down `opt_eq` slightly under ZJIT to fix this bug.

*...or will we*? [Kevin][] is working on [a pull request to hoist
PatchPoints](https://github.com/ruby/ruby/pull/20034). This is primarily
motivated by getting PatchPoints outside of inlined frames so that we can do
better inline frame elision, but it also helps here!

[Kevin]: https://railsatscale.com/authors/kevin-menard/

The PR moves PatchPoints, yes, and it also gives them different Snapshot
instructions if it moves them up above the Snapshot they were originally
referencing. For example, if we have the made-up HIR:

```
v0 = Something
v1 = Snapshot at opcode 4
v2 = IsBitEqual a, b
v3 = BoxBool v2
v4 = Snapshot at opcode 6, referencing v3
v5 = PatchPoint NoEPEscape (snapshot v4)
```

Kevin's patch would be able to move `v5` up above `v4` and give it a new home
right below `v1`. Then we can get rid of the only use of `v4` and therefore
also the only use of `v3`, meaning no more `BoxBool`!

Then all of the overhead *should* be gone.

## What did we even learn?

We learned a couple of things about CRuby internals:

* There are specialized instructions for common operations on common types that
  make the interpreter faster
* YJIT had an interesting accidental regression based on an interpreter change
* Benchmarks are performance "unit tests" and they are good for identifying
  this kind of thing with better than several month latency
* ZJIT had a "fun" bug because it made an assumption about interpreter
  internals and APIs that was not true
* Exposing the internals of a system (like making IR textually readable or
  otherwise viewable) is a great way to build understanding

Happy Friday.
